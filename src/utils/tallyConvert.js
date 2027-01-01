// ==========================================================
// TALLY: SALES VOUCHERS → PURCHASE VOUCHERS (between our own firms)
//
// The selling firm exports its sales vouchers from Tally (Alt+E → XML).
// This turns each one into a purchase voucher for the buying firm, with
// everything taken from the seller's invoice exactly as it is in Tally:
// date, invoice no. (→ Supplier Invoice No. + bill reference), items,
// batches, quantities, rates, discount, GST and round-off amounts.
// Only the buyer's side changes: voucher type "Purchase GST", ledger
// "Purchases GST", round-off ledger "Round Off", the party (= the seller
// as named in the buyer's books) and the signs of the amounts.
// Runs in the browser; nothing is stored.
// ==========================================================

export const PURCHASE = {
  vchType: "Purchase GST",
  ledger: "Purchases GST",
  roundLedger: "Round Off"
};

// Tally writes its XML in UTF-16; also accept UTF-8
export function decodeTallyFile(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  if (b.length > 1 && b[1] === 0 && b[0] !== 0) return new TextDecoder("utf-16le").decode(b);
  return new TextDecoder("utf-8").decode(b);
}

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const kid = (el, tag) => [...el.children].find(c => c.tagName === tag);
const kids = (el, tag) => [...el.children].filter(c => c.tagName === tag);
const txt = (el, tag) => (kid(el, tag)?.textContent ?? "").trim();
// "7925.86" → "-7925.86", "-96466.00" → "96466.00"
const neg = v => {
  const s = String(v || "").trim();
  if (!s || Number(s) === 0) return s || "0";
  return s.startsWith("-") ? s.slice(1) : "-" + s;
};

// → { seller, vouchers: [{ number, date, party, items, ledgers, total, lines }] }
export function readSalesFile(text) {
  // Tally writes control characters that XML does not allow: &#4; for "Not
  // Applicable" and raw \x04/\x05 inside some keys – they are dropped
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/^\uFEFF/, "").replace(/&#(?:[0-8]|1[124-9]|2\d|3[01]);/g, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  const doc = new DOMParser().parseFromString(clean, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("This is not a Tally XML file");
  const seller = (doc.getElementsByTagName("SVCURRENTCOMPANY")[0]?.textContent || "").trim();
  const vouchers = [...doc.getElementsByTagName("VOUCHER")]
    .filter(v => kids(v, "ALLINVENTORYENTRIES.LIST").length)
    .map(v => {
      const items = kids(v, "ALLINVENTORYENTRIES.LIST").map(i => ({
        name: txt(i, "STOCKITEMNAME"),
        rate: txt(i, "RATE"),
        discount: txt(i, "DISCOUNT"),
        amount: txt(i, "AMOUNT"),
        actualQty: txt(i, "ACTUALQTY"),
        billedQty: txt(i, "BILLEDQTY"),
        batches: kids(i, "BATCHALLOCATIONS.LIST").map(b => ({
          godown: txt(b, "GODOWNNAME"),
          name: txt(b, "BATCHNAME"),
          amount: txt(b, "AMOUNT"),
          actualQty: txt(b, "ACTUALQTY"),
          billedQty: txt(b, "BILLEDQTY")
        }))
      }));
      const ledgers = kids(v, "LEDGERENTRIES.LIST").map(l => ({
        name: txt(l, "LEDGERNAME"),
        amount: txt(l, "AMOUNT"),
        isParty: txt(l, "ISPARTYLEDGER") === "Yes",
        isTax: txt(l, "METHODTYPE") === "GST",
        isRound: (!!txt(l, "ROUNDTYPE") && txt(l, "ROUNDTYPE") !== "Not Applicable") || /round/i.test(txt(l, "LEDGERNAME"))
      })).filter(l => l.amount && Number(l.amount) !== 0);
      const party = ledgers.find(l => l.isParty);
      return {
        type: v.getAttribute("VCHTYPE") || txt(v, "VOUCHERTYPENAME"),
        number: txt(v, "VOUCHERNUMBER"),
        date: txt(v, "DATE"),
        party: txt(v, "PARTYLEDGERNAME") || party?.name || "",
        total: party ? neg(party.amount) : "",
        pieces: items.length,
        items,
        ledgers,
        others: ledgers.filter(l => !l.isParty && !l.isTax && !l.isRound).map(l => l.name)
      };
    });
  return { seller, vouchers };
}

function purchaseXml(v, supplier) {
  const p = esc(supplier);
  const inv = v.items.map(i => `
      <ALLINVENTORYENTRIES.LIST>
       <STOCKITEMNAME>${esc(i.name)}</STOCKITEMNAME>
       <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
       <RATE>${esc(i.rate)}</RATE>${i.discount ? `
       <DISCOUNT>${esc(i.discount)}</DISCOUNT>` : ""}
       <AMOUNT>${neg(i.amount)}</AMOUNT>
       <ACTUALQTY>${esc(i.actualQty)}</ACTUALQTY>
       <BILLEDQTY>${esc(i.billedQty)}</BILLEDQTY>${i.batches.map(b => `
       <BATCHALLOCATIONS.LIST>
        <GODOWNNAME>${esc(b.godown)}</GODOWNNAME>
        <BATCHNAME>${esc(b.name)}</BATCHNAME>
        <DESTINATIONGODOWNNAME>${esc(b.godown)}</DESTINATIONGODOWNNAME>
        <AMOUNT>${neg(b.amount)}</AMOUNT>
        <ACTUALQTY>${esc(b.actualQty)}</ACTUALQTY>
        <BILLEDQTY>${esc(b.billedQty)}</BILLEDQTY>
       </BATCHALLOCATIONS.LIST>`).join("")}
       <ACCOUNTINGALLOCATIONS.LIST>
        <LEDGERNAME>${esc(PURCHASE.ledger)}</LEDGERNAME>
        <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
        <AMOUNT>${neg(i.amount)}</AMOUNT>
       </ACCOUNTINGALLOCATIONS.LIST>
      </ALLINVENTORYENTRIES.LIST>`).join("");
  const led = v.ledgers.map(l => {
    if (l.isParty) return `
      <LEDGERENTRIES.LIST>
       <LEDGERNAME>${p}</LEDGERNAME>
       <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
       <ISPARTYLEDGER>Yes</ISPARTYLEDGER>
       <AMOUNT>${neg(l.amount)}</AMOUNT>
       <BILLALLOCATIONS.LIST>
        <NAME>${esc(v.number)}</NAME>
        <BILLTYPE>New Ref</BILLTYPE>
        <AMOUNT>${neg(l.amount)}</AMOUNT>
       </BILLALLOCATIONS.LIST>
      </LEDGERENTRIES.LIST>`;
    if (l.isRound) return `
      <LEDGERENTRIES.LIST>
       <ROUNDTYPE>Normal Rounding</ROUNDTYPE>
       <LEDGERNAME>${esc(PURCHASE.roundLedger)}</LEDGERNAME>
       <METHODTYPE>As Total Amount Rounding</METHODTYPE>
       <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
       <ROUNDLIMIT> 1</ROUNDLIMIT>
       <AMOUNT>${neg(l.amount)}</AMOUNT>
      </LEDGERENTRIES.LIST>`;
    return `
      <LEDGERENTRIES.LIST>
       <LEDGERNAME>${esc(l.name)}</LEDGERNAME>${l.isTax ? `
       <METHODTYPE>GST</METHODTYPE>` : ""}
       <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
       <AMOUNT>${neg(l.amount)}</AMOUNT>
      </LEDGERENTRIES.LIST>`;
  }).join("");
  return `
    <TALLYMESSAGE xmlns:UDF="TallyUDF">
     <VOUCHER VCHTYPE="${esc(PURCHASE.vchType)}" ACTION="Create" OBJVIEW="Invoice Voucher View">
      <DATE>${esc(v.date)}</DATE>
      <EFFECTIVEDATE>${esc(v.date)}</EFFECTIVEDATE>
      <REFERENCEDATE>${esc(v.date)}</REFERENCEDATE>
      <REFERENCE>${esc(v.number)}</REFERENCE>
      <VOUCHERTYPENAME>${esc(PURCHASE.vchType)}</VOUCHERTYPENAME>
      <PARTYNAME>${p}</PARTYNAME>
      <PARTYLEDGERNAME>${p}</PARTYLEDGERNAME>
      <PARTYMAILINGNAME>${p}</PARTYMAILINGNAME>
      <BASICBASEPARTYNAME>${p}</BASICBASEPARTYNAME>
      <NARRATION>${esc(`Purchase of ${supplier} invoice ${v.number} (converted from their Tally sales)`)}</NARRATION>
      <PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>
      <VCHENTRYMODE>Item Invoice</VCHENTRYMODE>
      <ISINVOICE>Yes</ISINVOICE>${inv}${led}
     </VOUCHER>
    </TALLYMESSAGE>`;
}

export function makePurchaseFile(vouchers, supplier) {
  return `<ENVELOPE>
 <HEADER>
  <TALLYREQUEST>Import Data</TALLYREQUEST>
 </HEADER>
 <BODY>
  <IMPORTDATA>
   <REQUESTDESC>
    <REPORTNAME>Vouchers</REPORTNAME>
   </REQUESTDESC>
   <REQUESTDATA>${vouchers.map(v => purchaseXml(v, supplier)).join("")}
   </REQUESTDATA>
  </IMPORTDATA>
 </BODY>
</ENVELOPE>
`;
}
