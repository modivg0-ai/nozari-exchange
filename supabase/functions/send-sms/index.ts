import { Webhook } from "npm:standardwebhooks@1.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const hookSecret = Deno.env.get("SEND_SMS_HOOK_SECRET");
  const apiKey = Deno.env.get("TEXTBEE_API_KEY");
  if (!hookSecret || !apiKey) {
    console.error("SMS function configuration is incomplete", {
      hasHookSecret: Boolean(hookSecret),
      hasTextBeeApiKey: Boolean(apiKey),
    });
    return new Response("Server configuration is incomplete", { status: 500 });
  }

  let event: any;
  try {
    const rawBody = await req.text();
    const normalizedSecret = hookSecret.replace(/^v1,whsec_/, "");
    const verifier = new Webhook(normalizedSecret);
    event = verifier.verify(rawBody, {
      "webhook-id": req.headers.get("webhook-id") ?? "",
      "webhook-timestamp": req.headers.get("webhook-timestamp") ?? "",
      "webhook-signature": req.headers.get("webhook-signature") ?? "",
    });
  } catch {
    console.error("SMS webhook signature verification failed");
    return new Response("Invalid webhook signature", { status: 401 });
  }

  const phone = event?.user?.phone;
  const otp = event?.sms?.otp;
  if (typeof phone !== "string" || typeof otp !== "string" || !phone || !otp) {
    console.error("SMS webhook payload is missing phone or OTP");
    return new Response("Missing phone number or OTP", { status: 400 });
  }

  const message = `کد تأیید صرافی نظری: ${otp}`;
  const payload: Record<string, unknown> = {
    recipients: [phone],
    message,
  };
  const deviceId = Deno.env.get("TEXTBEE_DEVICE_ID");
  if (deviceId) payload.deviceId = deviceId;

  try {
    const response = await fetch("https://api.textbee.dev/api/v1/gateway/send-sms", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      // Log only provider status metadata. Never log phone numbers, OTPs,
      // API keys, request payloads, or provider response bodies.
      console.error("TextBee rejected SMS request", {
        status: response.status,
        statusText: response.statusText,
        requestId: response.headers.get("x-request-id") ?? null,
      });
      return new Response("SMS provider rejected the request", { status: 502 });
    }

    console.log("TextBee accepted SMS request", { status: response.status });
    return new Response("{}", {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("TextBee request failed", {
      error: error instanceof Error ? error.message : "Unknown network error",
    });
    return new Response("SMS provider is unreachable", { status: 502 });
  }
});
