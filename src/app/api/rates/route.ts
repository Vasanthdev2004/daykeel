import { ratesBody } from "../../../lib/rates-client";
import { localRequest } from "../../../server/provider-store";
import { referenceRates } from "../../../server/reference-rates";

const headers = { "Cache-Control": "no-store" };
function fail(error: string, status: number) {
  return Response.json({ error }, { headers, status });
}

export async function POST(request: Request) {
  if (!localRequest(request))
    return fail("Open Daykeel on localhost to fetch exchange rates.", 403);
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    return fail("Expected JSON.", 415);
  if (Number(request.headers.get("content-length")) > 8192)
    return fail("Request too large.", 413);
  const body = await request.text().catch(() => "");
  if (body.length > 8192) return fail("Request too large.", 413);
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return fail("Expected JSON.", 400);
  }
  const parsed = ratesBody.safeParse(data);
  if (!parsed.success) return fail("Check the currency pairs and dates.", 400);
  try {
    const quotes = await referenceRates(parsed.data.requests, request.signal);
    return Response.json({ quotes }, { headers });
  } catch {
    return fail("Exchange rates are unavailable. Try again later.", 502);
  }
}
