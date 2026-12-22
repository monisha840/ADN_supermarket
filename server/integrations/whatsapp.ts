import { env, isWhatsAppLiveConfigured } from '../config/env.ts';

export interface WhatsAppSendRequest {
  toPhone: string;
  templateName: string;
  bodyParameters: string[];
}

export interface WhatsAppSendResult {
  adapterMode: 'META_CLOUD' | 'MOCK';
  success: boolean;
  mockLogged: boolean;
  httpStatus?: number;
  providerMessageId?: string;
  errorMessage?: string;
}

export function getActiveWhatsAppMode(): 'META_CLOUD' | 'MOCK' {
  return isWhatsAppLiveConfigured() ? 'META_CLOUD' : 'MOCK';
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

export async function sendWhatsAppTemplate(
  req: WhatsAppSendRequest,
): Promise<WhatsAppSendResult> {
  const cleanPhone = normalizePhone(req.toPhone);
  if (!cleanPhone || cleanPhone.length < 10) {
    return {
      adapterMode: getActiveWhatsAppMode(),
      success: false,
      mockLogged: false,
      errorMessage: 'Recipient phone number is missing or invalid.',
    };
  }

  if (!isWhatsAppLiveConfigured()) {
    return {
      adapterMode: 'MOCK',
      success: false, // Never falsely report real delivery in mock mode
      mockLogged: true,
      httpStatus: 200,
      errorMessage: 'MOCK mode — WhatsApp Cloud API credentials are not configured. Message logged only, NOT delivered.',
    };
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(env.whatsappApiVersion)}/${encodeURIComponent(env.whatsappPhoneNumberId)}/messages`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.whatsappAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: cleanPhone,
        type: 'template',
        template: {
          name: req.templateName,
          language: { code: 'en' },
          components: [
            {
              type: 'body',
              parameters: req.bodyParameters.map((text) => ({
                type: 'text',
                text: String(text).slice(0, 120),
              })),
            },
          ],
        },
      }),
    });

    const data = (await response.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!response.ok) {
      return {
        adapterMode: 'META_CLOUD',
        success: false,
        mockLogged: false,
        httpStatus: response.status,
        errorMessage: data.error?.message ?? `WhatsApp API returned HTTP ${response.status}`,
      };
    }

    return {
      adapterMode: 'META_CLOUD',
      success: true,
      mockLogged: false,
      httpStatus: response.status,
      providerMessageId: data.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      adapterMode: 'META_CLOUD',
      success: false,
      mockLogged: false,
      errorMessage: err instanceof Error ? err.message : 'Network error calling WhatsApp Cloud API',
    };
  }
}
