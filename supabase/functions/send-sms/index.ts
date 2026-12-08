import { Webhook } from "npm:standardwebhooks@1.0.0";

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" });
  }

  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
  const apiKey = Deno.env.get("TEXTBEE_API_KEY");
  const deviceId = Deno.env.get("TEXTBEE_DEVICE_ID");

  if (!hookSecret || !apiKey) {
    console.error("SMS configuration incomplete", {
      hasHookSecret: Boolean(hookSecret),
      hasTextBeeApiKey: Boolean(apiKey),
    });
    return jsonResponse(500, { error: "SMS configuration is incomplete" });
  }

  let event: any;

  try {
    const rawBody = await req.text();
    const secret = hookSecret.replace(/^v1,whsec_/, "");
    const verifier = new Webhook(secret);
    event = verifier.verify(rawBody, Object.fromEntries(req.headers));
  } catch (error) {
    console.error("SMS webhook verification failed", {
      error: error instanceof Error ? error.message : "Unknown verification error",
    });
    return jsonResponse(401, { error: "Invalid webhook signature" });
  }

  const phone = event?.user?.phone;
  const otp = event?.sms?.otp;

  if (
    typeof phone !== "string" ||
    typeof otp !== "string" ||
    phone.length === 0 ||
    otp.length === 0
  ) {
    console.error("SMS webhook payload is missing phone or OTP");
    return jsonResponse(400, { error: "Missing phone number or OTP" });
  }

  const payload: Record<string, unknown> = {
    recipients: [phone],
    message: `کد تأیید صرافی نظری: ${otp}`,
  };

  if (deviceId) {
    payload.deviceId = deviceId;
  }

  try {
    const response = await fetch(
      "https://api.textbee.dev/api/v1/gateway/send-sms",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(4000),
      },
    );

    if (!response.ok) {
      const responseText = await response.text();
      let providerMessage = "No readable error details returned";

      try {
        const providerBody = JSON.parse(responseText);
        const candidate = providerBody?.error ?? providerBody?.message;
        if (typeof candidate === "string" && candidate.length > 0) {
          providerMessage = candidate.slice(0, 300);
        }
      } catch {
        // Do not log an unstructured response body; it may contain private data.
      }

      console.error("TextBee rejected SMS request", {
        status: response.status,
        statusText: response.statusText,
        providerMessage,
      });
      return jsonResponse(502, { error: "SMS provider rejected the request" });
    }

    console.log("TextBee accepted SMS request", {
      status: response.status,
    });

    return jsonResponse(200, {});
  } catch (error) {
    console.error("TextBee request failed", {
      error: error instanceof Error ? error.message : "Unknown network error",
    });
    return jsonResponse(502, { error: "SMS provider is unreachable" });
  }
});
