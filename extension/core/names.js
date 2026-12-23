// Brand names the way people write them.
const NAMES = Object.fromEntries('PayPal WhatsApp LinkedIn DocuSign MetaMask PhonePe FedEx DHL USPS UPS HSBC SBI HDFC ICICI iCloud KuCoin OpenSea TrustWallet BankID MyGov AxisBank'.split(' ').map((n) => [n.toLowerCase(), n]));
export const pretty = (b) => NAMES[b] || b.replace(/^./, (c) => c.toUpperCase());
