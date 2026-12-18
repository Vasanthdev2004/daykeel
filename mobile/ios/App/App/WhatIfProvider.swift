import Capacitor
import Foundation
import Security

// The renderer supplies a provider and an operation. Only this plugin selects
// the destination and attaches a saved credential.
@objc(WhatIfProvider)
public final class WhatIfProvider: CAPPlugin, CAPBridgedPlugin, URLSessionDataDelegate, @unchecked Sendable {
    public let identifier = "WhatIfProvider"
    public let jsName = "WhatIfProvider"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "keys", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private static let endpoints = [
        "openai": "https://api.openai.com/v1",
        "anthropic": "https://api.anthropic.com/v1",
        "google": "https://generativelanguage.googleapis.com/v1beta/openai",
        "openrouter": "https://openrouter.ai/api/v1",
        "groq": "https://api.groq.com/openai/v1",
        "mistral": "https://api.mistral.ai/v1",
        "deepseek": "https://api.deepseek.com",
        "xai": "https://api.x.ai/v1"
    ]

    private final class Transfer {
        let call: CAPPluginCall
        let task: URLSessionDataTask
        let stream: Bool
        var count = 0
        var data = Data()

        init(_ call: CAPPluginCall, _ task: URLSessionDataTask, _ stream: Bool) {
            self.call = call
            self.task = task
            self.stream = stream
        }
    }

    // Keychain work, cancellation, delegate callbacks and the pending map use
    // one serial queue. The bridge receives all chunk events before resolve.
    private let worker = DispatchQueue(label: "app.whatif.studio.provider")
    private lazy var callbacks: OperationQueue = {
        let queue = OperationQueue()
        queue.maxConcurrentOperationCount = 1
        queue.underlyingQueue = self.worker
        return queue
    }()
    private var pending: [String: Transfer] = [:]

    private static func item(_ provider: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "app.whatif.studio.provider.v1",
            kSecAttrAccount as String: provider
        ]
    }

    private static func valid(_ key: String) -> Bool {
        (1...4096).contains(key.utf8.count) && key.utf8.allSatisfy { (33...126).contains($0) }
    }

    private static func read(_ provider: String) -> String? {
        var query = item(provider)
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    @objc func keys(_ call: CAPPluginCall) {
        worker.async {
            var result: [String: Any] = [:]
            for id in Self.endpoints.keys {
                // A status check without kSecReturnData never reads the key.
                if SecItemCopyMatching(Self.item(id) as CFDictionary, nil) == errSecSuccess {
                    result[id] = true
                }
            }
            call.resolve(result)
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        worker.async {
            let failure = "Could not update the device key."
            guard let id = call.getString("provider"), Self.endpoints[id] != nil
            else { return call.reject(failure) }
            let query = Self.item(id)
            if call.getBool("remove") == true {
                let status = SecItemDelete(query as CFDictionary)
                guard status == errSecSuccess || status == errSecItemNotFound
                else { return call.reject(failure) }
            } else {
                guard let key = call.getString("key"), Self.valid(key)
                else { return call.reject(failure) }
                let value: [String: Any] = [
                    kSecValueData as String: Data(key.utf8),
                    kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
                ]
                var status = SecItemUpdate(query as CFDictionary, value as CFDictionary)
                if status == errSecItemNotFound {
                    let entry = query.merging(value) { _, new in new }
                    status = SecItemAdd(entry as CFDictionary, nil)
                }
                guard status == errSecSuccess else { return call.reject(failure) }
            }
            call.resolve()
        }
    }

    private static func makeRequest(_ call: CAPPluginCall, action: String) -> URLRequest? {
        if action == "rates" {
            guard let query = call.getString("query"),
                  query.range(of: #"\A[A-Za-z0-9=&-]{1,160}\z"#, options: .regularExpression) != nil,
                  let url = URL(string: "https://api.frankfurter.dev/v2/rates?" + query)
            else { return nil }
            return URLRequest(url: url)
        }
        guard action == "generate" || action == "models",
              let provider = call.getString("provider"), let base = endpoints[provider]
        else { return nil }
        let anthropic = provider == "anthropic"
        let path = action == "models" ? "/models" : (anthropic ? "/messages" : "/chat/completions")
        let provided = action == "models" ? call.getString("key") : nil
        guard let key = provided ?? read(provider), valid(key), let url = URL(string: base + path)
        else { return nil }
        var request = URLRequest(url: url)
        if anthropic {
            request.setValue(key, forHTTPHeaderField: "x-api-key")
            request.setValue("2023-06-01", forHTTPHeaderField: "anthropic-version")
        } else {
            request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        }
        if action == "generate" {
            let body = call.getString("body") ?? ""
            guard body.utf8.count <= 65536 else { return nil }
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = Data(body.utf8)
        }
        return request
    }

    @objc func request(_ call: CAPPluginCall) {
        worker.async {
            guard let id = call.getString("id"),
                  id.range(of: #"\A[a-f0-9-]{36}\z"#, options: .regularExpression) != nil,
                  self.pending.count < 8, self.pending[id] == nil
            else { return call.reject("Request unavailable.") }
            guard let action = call.getString("action"),
                  let request = Self.makeRequest(call, action: action)
            else { return call.reject("Provider request failed.") }

            let config = URLSessionConfiguration.ephemeral
            config.httpShouldSetCookies = false
            config.httpCookieStorage = nil
            config.urlCredentialStorage = nil
            config.urlCache = nil
            config.requestCachePolicy = .reloadIgnoringLocalCacheData
            config.timeoutIntervalForRequest = action == "generate" ? 45 : 15
            config.timeoutIntervalForResource = 45
            let session = URLSession(configuration: config, delegate: self, delegateQueue: self.callbacks)
            let task = session.dataTask(with: request)
            task.taskDescription = id
            self.pending[id] = Transfer(call, task, action == "generate")
            task.resume()
            session.finishTasksAndInvalidate()
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        worker.async {
            if let id = call.getString("id") { self.abort(id) }
            call.resolve()
        }
    }

    private func abort(_ id: String) {
        if let transfer = pending.removeValue(forKey: id) {
            transfer.task.cancel()
            transfer.call.reject("Provider request failed.")
        }
    }

    public func urlSession(_ session: URLSession, task: URLSessionTask,
                           willPerformHTTPRedirection response: HTTPURLResponse,
                           newRequest request: URLRequest,
                           completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }

    public func urlSession(_ session: URLSession, dataTask: URLSessionDataTask,
                           didReceive response: URLResponse,
                           completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let id = dataTask.taskDescription, let transfer = pending[id],
              transfer.task === dataTask, let http = response as? HTTPURLResponse
        else { return completionHandler(.cancel) }
        guard http.statusCode == 200 else {
            pending.removeValue(forKey: id)
            completionHandler(.cancel)
            transfer.call.resolve(["status": http.statusCode])
            return
        }
        completionHandler(.allow)
    }

    public func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        guard let id = dataTask.taskDescription, let transfer = pending[id],
              transfer.task === dataTask else { return }
        guard data.count <= 4 * 1024 * 1024 - transfer.count else { return abort(id) }
        transfer.count += data.count
        if transfer.stream {
            notifyListeners("chunk", data: ["id": id, "bytes": data.base64EncodedString()])
        } else {
            transfer.data.append(data)
        }
    }

    public func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let id = task.taskDescription, let transfer = pending[id],
              transfer.task === task else { return }
        pending.removeValue(forKey: id)
        guard error == nil, (task.response as? HTTPURLResponse)?.statusCode == 200
        else { return transfer.call.reject("Provider request failed.") }
        var result: [String: Any] = ["status": 200]
        if !transfer.stream { result["text"] = String(decoding: transfer.data, as: UTF8.self) }
        transfer.call.resolve(result)
    }
}
