const BILL_VAT_FEE = 100;
const BILL_VAT_CATEGORIES = new Set(['Electricity', 'Pay TV']);

export const getBillVatAmount = (category) => BILL_VAT_CATEGORIES.has(category) ? BILL_VAT_FEE : 0;
export const getBillTotalAmount = (bill) => Number(bill.amount) + Number(bill.vatAmount || 0);
