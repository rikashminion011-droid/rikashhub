import { describe, expect, it } from "vitest";
import { bankInSms, readPaymentSms } from "@/features/quick-pay/payment-sms";

const TODAY = "2026-12-30";
const read = (text: string) => readPaymentSms(text, TODAY);

describe("a bank's payment SMS", () => {
  it.each([
    ["Rs.250.00 debited from A/c XX1234 on 25-12-26; TEA SHOP credited. UPI:612110414150. Avl Bal Rs.9,000.00", 25000, "TEA SHOP", "2026-12-25"],
    ["Sent Rs.1.00\nFrom HDFC Bank A/C *1234\nTo Person A\nOn 30/12/26\nRef 612110414150\nNot You? Call 18002586161/SMS BLOCK UPI to 7308080808", 100, "Person A", "2026-12-30"],
    ["Dear UPI user A/C X1234 debited by 20.0 on date 29Dec26 trf to SHOP ONE Refno 612110414150", 2000, "SHOP ONE", "2026-12-29"],
    ["An amount of INR 1,500.50 has been DEBITED to your account XXX123 on 30/12/2026. Total Avail.bal INR 10.00", 150050, "", "2026-12-30"],
    ["You paid ₹40 to Person B", 4000, "Person B", undefined],
    ["Rs.19.99 debited. If not done by you, raise a request", 1999, "", undefined],
    // Made-up messages in the shapes other banks use
    ["ICICI Bank Acct XX123 debited for Rs 250.00 on 30-Dec-26; TEA SHOP credited. UPI:612110414150. Call 18002662 for dispute.", 25000, "TEA SHOP", "2026-12-30"],
    ["INR 250.00 debited\nA/c no. XX1234\n30-12-26, 12:01:02\nUPI/P2M/612110414150/TEA SHOP\nNot you? SMS BLOCKUPI Cust ID to 919951860002\nAxis Bank", 25000, "", "2026-12-30"],
    ["Sent Rs.250.00 from Kotak Bank AC X1234 to shop@upi on 30-12-26.UPI Ref 612110414150. Not you, kotak.com/fraud", 25000, "shop@upi", "2026-12-30"],
    ["Rs 250.00 debited from a/c **1234 on 30-12-26 to VPA shop@ybl(UPI Ref No 612110414150). Not you? Call 18002586161", 25000, "shop@ybl", "2026-12-30"],
    ["Rs.250.00 Dr. from A/C XXXXXX1234 and Cr. to shop@ybl. Ref:612110414150. AvlBal:Rs900.00", 25000, "shop@ybl", undefined],
    ["Your a/c no. XXXXX1234 is debited for Rs.250.00 on 30-12-2026 (UPI Ref no 612110414150). If not requested by you, call us", 25000, "", "2026-12-30"],
    ["₹250.00 spent on your Credit Card ending 1234 at SWIGGY on 30/12/26. Never share your OTP", 25000, "SWIGGY", "2026-12-30"],
  ])("%s", (text, amountPaise, payee, date) => expect(read(text)).toEqual({ amountPaise, payee, date }));

  it.each(["Rs.500 credited to your A/c XX1234 by UPI", "Person A paid you ₹400", "123456 is the OTP for Rs.250 to be debited. Do not share OTP with anyone", "Person A has requested Rs.250. It will leave your account when paid", "Payment of Rs.250 failed. Amount debited will be reversed", "Rs.99 will be debited on 31-12-26", "Lunch at 1? I paid yesterday", ""])("is not a payment: %s", (text) => expect(read(text)).toBeNull());

  it("leaves out a day that is ahead, long past or not a day", () => {
    for (const day of ["31-12-26", "01-01-26", "31-11-26", "261230"]) expect(read(`Rs.5 debited on ${day}`)?.date).toBeUndefined();
  });

  it("finds the bank only when one fits", () => {
    const bank = (id: string, mainName: string, name: string) => ({ id, mainName, name, label: `${mainName} → ${name}` });
    const banks = [bank("a", "GPay", "HDFC"), bank("b", "PhonePe", "HDFC"), bank("c", "GPay", "Canara Bank"), bank("d", "Cash", "Cash")];
    expect(bankInSms("Sent Rs.1 From HDFC Bank A/C *1234", banks)).toBe("a");
    expect(bankInSms("Rs.1 debited -Canara Bank", banks)).toBe("c");
    expect(bankInSms("Rs.1 debited", banks)).toBeNull();
    expect(bankInSms("HDFC", [bank("a", "X", "HDFC"), bank("b", "Y", "HDFC")])).toBeNull();
  });
});
