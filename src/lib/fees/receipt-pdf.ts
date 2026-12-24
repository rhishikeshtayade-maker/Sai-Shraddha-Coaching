import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { amountInWordsINR } from "./currency";

export interface ReceiptPdfPayload {
  instituteName: string;
  receiptNumber: string;
  paymentDate: string;
  studentName: string;
  studentCode: string;
  className: string;
  batchName: string;
  feeDescription: string;
  amountReceived: number;
  paymentMethodLabel: string;
  transactionReference?: string | null;
  previousBalance: number;
  remainingBalance: number;
  authorizedSignatory: string;
  receiptFooter: string;
  logoBytes?: Uint8Array | null;
}

function formatRs(amount: number): string {
  return `Rs. ${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

/**
 * Generates a print-friendly A4 Fee Payment Receipt PDF using pdf-lib.
 * Compatible with both Node.js and Cloudflare Workers (no native binaries).
 */
export async function generateFeeReceiptPdf(
  data: ReceiptPdfPayload
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const forest = rgb(0.106, 0.263, 0.196); // #1b4332
  const dark = rgb(0.102, 0.141, 0.122); // #1a241f
  const muted = rgb(0.427, 0.478, 0.451); // #6d7a73
  const border = rgb(0.886, 0.898, 0.875); // #e2e5df
  const softBg = rgb(0.953, 0.957, 0.945); // #f3f4f1

  const margin = 44;
  let y = height - 48;

  // Outer receipt border
  page.drawRectangle({
    x: margin - 12,
    y: 48,
    width: width - (margin - 12) * 2,
    height: height - 96,
    borderColor: border,
    borderWidth: 1,
  });

  // Top Header Band
  if (data.logoBytes && data.logoBytes.byteLength > 0) {
    try {
      const jpgImage = await pdfDoc.embedJpg(data.logoBytes);
      page.drawImage(jpgImage, {
        x: margin,
        y: y - 44,
        width: 48,
        height: 48,
      });
    } catch {
      // Fallback gracefully if logo cannot be embedded
    }
  }

  const textX = data.logoBytes ? margin + 60 : margin;
  page.drawText(data.instituteName, {
    x: textX,
    y: y - 14,
    size: 16,
    font: fontBold,
    color: forest,
  });
  page.drawText("FEE PAYMENT RECEIPT", {
    x: textX,
    y: y - 32,
    size: 10,
    font: fontBold,
    color: muted,
  });

  // Receipt No & Date on right
  page.drawText(`Receipt No: ${data.receiptNumber}`, {
    x: width - margin - 170,
    y: y - 14,
    size: 10,
    font: fontBold,
    color: dark,
  });
  page.drawText(`Date: ${data.paymentDate}`, {
    x: width - margin - 170,
    y: y - 30,
    size: 9.5,
    font: fontRegular,
    color: muted,
  });

  y -= 66;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 1,
    color: border,
  });

  // Student Details Section
  y -= 24;
  page.drawText("STUDENT DETAILS", {
    x: margin,
    y,
    size: 9,
    font: fontBold,
    color: forest,
  });

  y -= 18;
  const drawRow = (label: string, value: string, yPos: number) => {
    page.drawText(label, { x: margin, y: yPos, size: 10, font: fontRegular, color: muted });
    page.drawText(value, { x: margin + 150, y: yPos, size: 10, font: fontBold, color: dark });
  };

  drawRow("Student Name:", data.studentName, y);
  y -= 18;
  drawRow("Student ID:", data.studentCode, y);
  y -= 18;
  drawRow("Academic Class:", data.className || "-", y);
  y -= 18;
  drawRow("Batch:", data.batchName || "-", y);

  y -= 24;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 1,
    color: border,
  });

  // Payment Summary Box
  y -= 24;
  page.drawText("PAYMENT DETAILS", {
    x: margin,
    y,
    size: 9,
    font: fontBold,
    color: forest,
  });

  y -= 18;
  drawRow("Fee Description:", data.feeDescription, y);
  y -= 18;
  drawRow("Payment Method:", data.paymentMethodLabel, y);
  if (data.transactionReference) {
    y -= 18;
    drawRow("Reference No:", data.transactionReference, y);
  }

  y -= 28;
  page.drawRectangle({
    x: margin,
    y: y - 78,
    width: width - margin * 2,
    height: 92,
    color: softBg,
    borderColor: border,
    borderWidth: 1,
  });

  const boxTop = y - 6;
  drawRow("Previous Balance:", formatRs(data.previousBalance), boxTop);
  drawRow("Amount Received:", formatRs(data.amountReceived), boxTop - 22);
  drawRow("Remaining Balance:", formatRs(data.remainingBalance), boxTop - 44);

  page.drawText(`In Words: ${amountInWordsINR(data.amountReceived)}`, {
    x: margin + 10,
    y: boxTop - 64,
    size: 9,
    font: fontBold,
    color: forest,
  });

  // Signature & Footer
  const sigY = 130;
  page.drawLine({
    start: { x: width - margin - 170, y: sigY },
    end: { x: width - margin, y: sigY },
    thickness: 1,
    color: dark,
  });
  page.drawText(data.authorizedSignatory, {
    x: width - margin - 170,
    y: sigY - 15,
    size: 9.5,
    font: fontBold,
    color: dark,
  });

  page.drawText(data.receiptFooter, {
    x: margin,
    y: 74,
    size: 8.5,
    font: fontRegular,
    color: muted,
  });

  return pdfDoc.save();
}
