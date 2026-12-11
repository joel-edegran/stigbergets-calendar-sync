import { formatDate } from './api';
import { CONFIG, getNotificationEmail } from './config';
import { CreatedProductSummary } from './types';

const ZERO_CREATED_COUNT = 0;

export interface NotificationSummaryRequest {
  subject: string;
  createdProducts: CreatedProductSummary[];
  existingCount: number;
}

export function sendNotificationEmail(request: NotificationSummaryRequest): void {
  if (!CONFIG.areEmailNotificationsEnabled) {
    return;
  }

  const createdCount = request.createdProducts.length;
  if (createdCount === ZERO_CREATED_COUNT) {
    return;
  }

  const recipientEmail = getNotificationEmail();
  if (!recipientEmail) {
    return;
  }

  const bodyLines = [
    'Summary of release calendar sync:',
    `• New events created: ${createdCount}`,
    `• Existing events skipped: ${request.existingCount}`,
    '',
    'Added products:',
  ];

  for (const createdItem of request.createdProducts) {
    bodyLines.push(
      `${createdItem.emoji} [${formatDate(createdItem.launchDate)}] (${createdItem.entityLabel}) ${createdItem.productName} (No. ${createdItem.productNumber})`
    );
  }

  MailApp.sendEmail({
    to: recipientEmail,
    subject: request.subject,
    body: bodyLines.join('\n'),
  });

  Logger.log(`Notification email sent to ${recipientEmail}`);
}