import Capacitor
import CryptoKit
import Foundation
import Network
import Security

private let linkLimit = 12 * 1024 * 1024

@objc(WhatIfLink)
public final class WhatIfLink: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WhatIfLink"
    public let jsName = "WhatIfLink"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    // All requests, callbacks, timeouts and chunk events run on this queue.
    private let queue = DispatchQueue(label: "app.whatif.studio.link")
    private var active: [String: Exchange] = [:]

    @objc func request(_ call: CAPPluginCall) {
        queue.async {
            guard let id = call.getString("id"), UUID(uuidString: id)?.uuidString.lowercased() == id,
                  self.active[id] == nil, self.active.count < 8,
                  let exchange = Exchange(call, id: id, owner: self)
            else { return call.reject("Desktop request unavailable.") }
            self.active[id] = exchange
            exchange.start(on: self.queue)
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        queue.async {
            if let id = call.getString("id") { self.active[id]?.finish(nil) }
            call.resolve()
        }
    }

    private final class Exchange {
        private weak var owner: WhatIfLink?
        private let id: String
        private let call: CAPPluginCall
        private let action: String
        private let address: IPv4Address
        private let port: NWEndpoint.Port
        private let pin: String
        private var message: Data
        private var connection: NWConnection?
        private var verified = false
        private var reply = DesktopReply()
        private var body = Data()

        init?(_ call: CAPPluginCall, id: String, owner: WhatIfLink) {
            guard let host = call.getString("host"), host.utf8.count <= 21,
                  let pin = call.getString("pin"), Self.isHex(pin),
                  let token = call.getString("token"), Self.isHex(token),
                  let action = call.getString("action"),
                  ["pair", "sync", "write", "generate", "rates", "disconnect"].contains(action),
                  let payload = call.getString("body"), payload.utf8.count <= linkLimit
            else { return nil }

            // Parse a canonical IPv4 literal and numeric port before constructing
            // any URL or header. No DNS address, hostname, userinfo or path.
            let parts = host.split(separator: ":", omittingEmptySubsequences: false)
            guard parts.count == 2, let address = IPv4Address(String(parts[0])),
                  let number = UInt16(parts[1]), number >= 1024,
                  let port = NWEndpoint.Port(rawValue: number) else { return nil }
            let ip = Array(address.rawValue)
            guard ip.count == 4, ip.map({ String($0) }).joined(separator: ".") + ":" + String(number) == host,
                  ip[0] == 10 || (ip[0] == 172 && (16...31).contains(ip[1])) ||
                  (ip[0] == 192 && ip[1] == 168) else { return nil }

            self.owner = owner
            self.call = call
            self.id = id
            self.pin = pin
            self.address = address
            self.port = port
            self.action = action
            let headers = [
                "POST /\(action) HTTP/1.1",
                "Host: \(host)",
                "Authorization: Bearer \(token)",
                "Content-Type: application/json",
                "Content-Length: \(payload.utf8.count)",
                "Accept-Encoding: identity",
                "Connection: close", "", ""
            ]
            message = Data(headers.joined(separator: "\r\n").utf8)
            message.append(contentsOf: payload.utf8)
        }

        private static func isHex(_ value: String) -> Bool {
            value.utf8.count == 64 && value.utf8.allSatisfy {
                (48...57).contains($0) || (97...102).contains($0)
            }
        }

        private func matches(_ trust: SecTrust) -> Bool {
            // The scanned certificate is the only anchor for this connection.
            // Validate server usage, the IP SAN and the current date as well.
            let ip = address.rawValue.map { String($0) }.joined(separator: ".")
            guard SecTrustSetNetworkFetchAllowed(trust, false) == errSecSuccess,
                  SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, ip as CFString)) == errSecSuccess,
                  SecTrustSetVerifyDate(trust, Date() as CFDate) == errSecSuccess,
                  let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
                  chain.count == 1, let leaf = chain.first
            else { return false }
            let digest = SHA256.hash(data: SecCertificateCopyData(leaf) as Data)
            guard digest.map({ String(format: "%02x", $0) }).joined() == pin,
                  SecTrustSetAnchorCertificates(trust, [leaf] as CFArray) == errSecSuccess,
                  SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess
            else { return false }
            return SecTrustEvaluateWithError(trust, nil)
        }

        func start(on queue: DispatchQueue) {
            // Each exchange uses a fresh TLS connection to the validated IP.
            // The transport has no cookie jar, redirect handling or cache.
            let tls = NWProtocolTLS.Options()
            let options = tls.securityProtocolOptions
            sec_protocol_options_set_min_tls_protocol_version(options, .TLSv12)
            sec_protocol_options_set_tls_resumption_enabled(options, false)
            sec_protocol_options_add_tls_application_protocol(options, "http/1.1")
            sec_protocol_options_set_verify_block(options, { [weak self] _, trust, complete in
                guard let self else { return complete(false) }
                self.verified = self.matches(sec_trust_copy_ref(trust).takeRetainedValue())
                complete(self.verified)
            }, queue)
            let parameters = NWParameters(tls: tls, tcp: NWProtocolTCP.Options())
            parameters.preferNoProxies = true
            let socket = NWConnection(host: .ipv4(address), port: port, using: parameters)
            connection = socket
            socket.stateUpdateHandler = { [weak self] state in
                guard let self else { return }
                switch state {
                case .ready:
                    guard self.verified else { return self.finish(nil) }
                    guard !self.message.isEmpty else { return }
                    self.connection?.send(content: self.message, completion: .contentProcessed { [weak self] error in
                        if error == nil { self?.receive() } else { self?.finish(nil) }
                    })
                    self.message = Data()
                case .failed, .cancelled:
                    self.finish(nil)
                default:
                    break
                }
            }
            let seconds = action == "generate" ? 100 : (action == "pair" ? 65 : 15)
            queue.asyncAfter(deadline: .now() + .seconds(seconds)) { [weak self] in self?.finish(nil) }
            socket.start(queue: queue)
        }

        private func receive() {
            connection?.receive(minimumIncompleteLength: 1, maximumLength: 32768) {
                [weak self] data, _, closed, error in
                guard let self, self.owner?.active[self.id] === self else { return }
                do {
                    var bytes = Data()
                    let status = try self.reply.append(data ?? Data(), output: &bytes)
                    if !bytes.isEmpty {
                        if self.action == "generate" {
                            self.owner?.notifyListeners("chunk", data: [
                                "id": self.id, "bytes": bytes.base64EncodedString()
                            ])
                        } else {
                            self.body.append(bytes)
                        }
                    }
                    if let status { return self.finish(status) }
                    guard error == nil && !closed else { return self.finish(nil) }
                    self.receive()
                } catch {
                    self.finish(nil)
                }
            }
        }

        func finish(_ status: Int?) {
            guard let owner, owner.active[id] === self else { return }
            owner.active.removeValue(forKey: id)
            connection?.cancel()
            guard let status else { return call.reject("Desktop request failed.") }
            var result: [String: Any] = ["status": status]
            if status == 200 && action != "generate" {
                result["text"] = String(decoding: body, as: UTF8.self)
            }
            call.resolve(result)
        }

        deinit { connection?.cancel() }
    }
}

// Only the desktop's two HTTP/1.1 response formats are accepted. In particular,
// socket closure alone cannot signal success for a truncated reply or stream.
private struct DesktopReply {
    private enum Phase {
        case headers, size, bytes(Int), boundary(last: Bool)
    }
    private enum Failure: Error { case invalid }
    private static let separator = Data("\r\n\r\n".utf8)
    private static let newline = Data("\r\n".utf8)
    private var phase = Phase.headers
    private var buffer = Data()
    private var chunked = false
    private var remaining = linkLimit

    private mutating func readHeaders(_ data: Data) throws -> Int {
        guard let raw = String(data: data, encoding: .utf8) else { throw Failure.invalid }
        let lines = raw.components(separatedBy: "\r\n")
        let statusLine = lines[0].split(separator: " ")
        guard statusLine.count >= 2, statusLine[0] == "HTTP/1.1",
              let status = Int(statusLine[1]), (200...599).contains(status) else { throw Failure.invalid }
        if status != 200 { return status }
        var length: Int?
        for line in lines.dropFirst() {
            let pair = line.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
            guard pair.count == 2 else { throw Failure.invalid }
            let value = pair[1].trimmingCharacters(in: .whitespaces).lowercased()
            switch pair[0].lowercased() {
            case "content-length":
                guard length == nil, let n = Int(value), (0...linkLimit).contains(n),
                      String(n) == value else { throw Failure.invalid }
                length = n
            case "transfer-encoding":
                guard !chunked, value == "chunked" else { throw Failure.invalid }
                chunked = true
            case "content-encoding":
                guard value == "identity" else { throw Failure.invalid }
            default:
                continue
            }
        }
        if let length {
            guard !chunked else { throw Failure.invalid }
            phase = .bytes(length)
        } else {
            guard chunked else { throw Failure.invalid }
            phase = .size
        }
        return status
    }

    mutating func append(_ data: Data, output: inout Data) throws -> Int? {
        buffer.append(data)
        while true {
            switch phase {
            case .headers:
                guard let split = buffer.range(of: Self.separator) else {
                    if buffer.count > 16384 { throw Failure.invalid }
                    return nil
                }
                let fields = buffer[..<split.lowerBound]
                guard fields.count <= 16384 else { throw Failure.invalid }
                let status = try readHeaders(fields)
                if status != 200 { return status }
                buffer.removeFirst(split.upperBound - buffer.startIndex)
            case .size:
                guard let split = buffer.range(of: Self.newline) else {
                    if buffer.count > 9 { throw Failure.invalid }
                    return nil
                }
                let hex = String(decoding: buffer[..<split.lowerBound], as: UTF8.self)
                guard hex.count <= 8, hex.allSatisfy({ $0.isHexDigit }),
                      let n = Int(hex, radix: 16), n <= remaining else { throw Failure.invalid }
                buffer.removeFirst(split.upperBound - buffer.startIndex)
                phase = n == 0 ? .boundary(last: true) : .bytes(n)
            case .bytes(let n):
                let count = min(n, buffer.count)
                output.append(buffer.prefix(count))
                buffer.removeFirst(count)
                remaining -= count
                if count < n {
                    phase = .bytes(n - count)
                    return nil
                }
                if !chunked { return 200 }
                phase = .boundary(last: false)
            case .boundary(let last):
                guard buffer.count >= 2 else { return nil }
                guard buffer.starts(with: Self.newline) else { throw Failure.invalid }
                if last { return 200 }
                buffer.removeFirst(2)
                phase = .size
            }
        }
    }
}
