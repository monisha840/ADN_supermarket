import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { notificationAttempts, notificationEvents, storeSettings } from '../../src/db/schema.ts';
import { env } from '../config/env.ts';
import { getActiveWhatsAppMode, sendWhatsAppTemplate } from '../integrations/whatsapp.ts';
import { logger } from '../utils/logger.ts';
import { isDemoPhone } from '../config/demo.ts';
import { formatINR } from '../../shared/pricing.ts';
import { NOTIFICATION_EVENTS, ORDER_STATUS_LABELS, type OrderStatus } from '../../shared/constants.ts';

/** Readable plain-text WhatsApp messages (parameter order matches the Meta template parameters). */
export function buildNotificationText(eventType: string, params: string[], storeName: string): string {
  const [a = '', b = '', c = ''] = params;
  switch (eventType) {
    case NOTIFICATION_EVENTS.ORDER_PLACED_OWNER:
      // [orderNumber, customerName, total]
      return [
        `*New order received* 🛒`,
        ``,
        `Order: *${a}*`,
        `Customer: ${b}`,
        `Total: ${c}`,
        ``,
        `Open the ${storeName} admin panel to review and accept it.`,
      ].join('\n');
    case NOTIFICATION_EVENTS.ORDER_CONFIRMED_CUSTOMER:
      // [customerName, orderNumber, total]
      return [
        `Hi ${a}, thank you for shopping with ${storeName}! ✅`,
        ``,
        `Your order *${b}* has been placed.`,
        `Order total: ${c}`,
        ``,
        `We'll message you here as your order progresses.`,
      ].join('\n');
    case NOTIFICATION_EVENTS.ORDER_STATUS_UPDATED_CUSTOMER:
      // [customerName, orderNumber, statusLabel]
      return [
        `Hi ${a}, an update on your ${storeName} order *${b}*:`,
        ``,
        `Status: *${c}*`,
        ``,
        `Thank you for shopping with us.`,
      ].join('\n');
    default:
      return params.filter(Boolean).join(' | ') || eventType;
  }
}

export async function enqueueOrderNotifications(params: {
  orderId: string;
  orderNumber: string;
  eventKind: 'PLACED' | 'STATUS_UPDATED';
  newStatus: OrderStatus;
  grandTotalPaise: number;
  customerName: string;
  customerPhone?: string | null;
}) {
  const mode = getActiveWhatsAppMode();
  const [settings] = await db.select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
  const ownerPhone = settings?.ownerWhatsappPhone || env.whatsappOwnerPhone || 'not-configured';

  const eventsToCreate: Array<{
    eventType: string;
    recipientPhone: string;
    templateName: string;
    dedupeKey: string;
    parameters: string[];
  }> = [];
  const storeName = settings?.storeName || 'our store';

  if (params.eventKind === 'PLACED') {
    eventsToCreate.push({
      eventType: NOTIFICATION_EVENTS.ORDER_PLACED_OWNER,
      recipientPhone: ownerPhone,
      templateName: env.whatsappTemplateOwnerNewOrder,
      dedupeKey: `${NOTIFICATION_EVENTS.ORDER_PLACED_OWNER}:${params.orderId}`,
      parameters: [params.orderNumber, params.customerName, formatINR(params.grandTotalPaise)],
    });

    if (params.customerPhone) {
      eventsToCreate.push({
        eventType: NOTIFICATION_EVENTS.ORDER_CONFIRMED_CUSTOMER,
        recipientPhone: params.customerPhone,
        templateName: env.whatsappTemplateCustomerConfirm,
        dedupeKey: `${NOTIFICATION_EVENTS.ORDER_CONFIRMED_CUSTOMER}:${params.orderId}`,
        parameters: [params.customerName, params.orderNumber, formatINR(params.grandTotalPaise)],
      });
    }
  } else if (params.customerPhone) {
    eventsToCreate.push({
      eventType: NOTIFICATION_EVENTS.ORDER_STATUS_UPDATED_CUSTOMER,
      recipientPhone: params.customerPhone,
      templateName: env.whatsappTemplateCustomerStatus,
      dedupeKey: `${NOTIFICATION_EVENTS.ORDER_STATUS_UPDATED_CUSTOMER}:${params.orderId}:${params.newStatus}`,
      parameters: [
        params.customerName,
        params.orderNumber,
        ORDER_STATUS_LABELS[params.newStatus] ?? params.newStatus,
      ],
    });
  }

  for (const item of eventsToCreate) {
    try {
      const [inserted] = await db
        .insert(notificationEvents)
        .values({
          orderId: params.orderId,
          channel: 'WHATSAPP',
          adapterMode: mode,
          eventType: item.eventType,
          recipientPhone: item.recipientPhone,
          templateName: item.templateName,
          templatePayload: {
            bodyParameters: item.parameters,
            // Plain-text body for providers without Meta templates (Evolution Go)
            text: buildNotificationText(item.eventType, item.parameters, storeName),
          },
          dedupeKey: item.dedupeKey,
          status: 'PENDING',
        })
        .onConflictDoNothing()
        .returning();

      if (inserted) {
        // Dispatch non-blockingly so order placement never fails because of WhatsApp
        void dispatchNotificationEvent(inserted.id);
      }
    } catch (err) {
      logger.error('Failed to enqueue WhatsApp notification event', err, { orderId: params.orderId });
    }
  }
}

export async function dispatchNotificationEvent(eventId: string) {
  const [event] = await db
    .select()
    .from(notificationEvents)
    .where(eq(notificationEvents.id, eventId))
    .limit(1);

  if (!event || event.status === 'SENT') return;

  const payload = event.templatePayload as { bodyParameters?: string[]; text?: string };
  const attemptNumber = event.attemptCount + 1;

  // Mock customers (fake 90000xxxxx numbers) must never be messaged from the store's real WhatsApp.
  if (isDemoPhone(event.recipientPhone)) {
    const note = 'Demo number: logged only, not sent.';
    await db.insert(notificationAttempts).values({
      notificationEventId: event.id,
      attemptNumber,
      adapterMode: 'MOCK',
      success: false,
      errorMessage: note,
    });
    await db
      .update(notificationEvents)
      .set({ status: 'MOCK_LOGGED', attemptCount: attemptNumber, lastError: note, updatedAt: new Date() })
      .where(eq(notificationEvents.id, event.id));
    return;
  }

  const result = await sendWhatsAppTemplate({
    toPhone: event.recipientPhone,
    templateName: event.templateName,
    bodyParameters: payload.bodyParameters ?? [],
    text: payload.text ?? buildNotificationText(event.eventType, payload.bodyParameters ?? [], 'our store'),
  });

  await db.insert(notificationAttempts).values({
    notificationEventId: event.id,
    attemptNumber,
    adapterMode: result.adapterMode,
    httpStatus: result.httpStatus ?? null,
    providerMessageId: result.providerMessageId ?? null,
    success: result.success,
    errorMessage: result.errorMessage ?? null,
  });

  const nextStatus = result.mockLogged
    ? 'MOCK_LOGGED'
    : result.success
      ? 'SENT'
      : 'FAILED';

  await db
    .update(notificationEvents)
    .set({
      adapterMode: result.adapterMode,
      status: nextStatus,
      attemptCount: attemptNumber,
      lastError: result.success ? null : (result.errorMessage ?? null),
      sentAt: result.success ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(notificationEvents.id, event.id));
}
