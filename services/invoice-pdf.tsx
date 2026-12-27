/* eslint-disable jsx-a11y/alt-text -- react-pdf Image is a PDF primitive, not an HTML image. */
import { Document, Page, Text, View, Image, Svg, Path, Rect, Circle, StyleSheet, Font, renderToBuffer } from "@react-pdf/renderer";
import path from "node:path";
import { invoiceDiscountLabel } from "@/lib/invoice-discount";
import { readFile } from "node:fs/promises";
import { receiptDate, receiptInvoiceScale, receiptLogo, receiptMoney, receiptPaymentLabel, receiptServiceDisplayName, receiptTotals, receiptTotalDisplay, type ReceiptDocument } from "@/lib/invoice-receipts";

Font.register({family:"Invoice Roboto",fonts:[
  {src:path.join(process.cwd(),"public/fonts/Roboto-Invoice-Regular.woff"),fontWeight:400},
  {src:path.join(process.cwd(),"public/fonts/Roboto-Invoice-Bold.woff"),fontWeight:700},
  {src:path.join(process.cwd(),"public/fonts/Roboto-Invoice-BoldItalic.woff"),fontWeight:700,fontStyle:"italic"},
]});
Font.registerHyphenationCallback(word=>[word]);
// The supplied HTML prints at 2.02mm/em on A4 with 10mm page margins.
const e=2.02*72/25.4,blue="#0b1179";
const styles=StyleSheet.create({
  page:{padding:10*72/25.4,paddingBottom:32,fontFamily:"Invoice Roboto",fontSize:e,color:"#07090c",backgroundColor:"#fff"},
  card:{width:85.4*e,alignSelf:"center",backgroundColor:"#e3ebf2",borderRadius:4.6*e,paddingTop:1.8*e,paddingHorizontal:2.6*e,paddingBottom:e},
  artwork:{marginTop:-1.8*e,marginHorizontal:-2.6*e,paddingTop:1.8*e,marginBottom:1.3*e,backgroundColor:"#dfebf2",borderTopLeftRadius:4.6*e,borderTopRightRadius:4.6*e,overflow:"hidden"},
  headerImage:{width:85.4*e,height:85.4*e*786/1999},
  header:{alignItems:"center",paddingTop:2*e,paddingBottom:3*e,marginBottom:1.3*e,borderBottomWidth:.26*e,borderBottomColor:blue},
  logo:{width:70*e,height:18*e,objectFit:"contain",marginBottom:e},
  brand:{fontSize:4.35*e,fontWeight:700,textAlign:"center",marginBottom:e},
  contact:{textAlign:"center",fontSize:2.6*e,lineHeight:1.3},
  details:{flexDirection:"row",gap:2.3*e,marginBottom:3*e},
  detailBox:{width:39.6*e,minHeight:19*e,borderWidth:.15*e,borderColor:"#ffffff65",borderRadius:2.2*e,backgroundColor:"#e9edf5",paddingTop:3*e,paddingLeft:2.8*e,paddingRight:e,flexDirection:"row",gap:2.6*e},
  detailText:{flex:1,minWidth:0},small:{fontSize:2.6*e,lineHeight:1.2},strong:{fontSize:3.6*e,fontWeight:700,lineHeight:1.25},phone:{fontSize:3.2*e,lineHeight:1.35},
  detailMeta:{width:38.3*e,paddingTop:1.3*e,paddingBottom:1.7*e,paddingLeft:3.4*e,flexDirection:"column",gap:1.7*e},
  metaRow:{flexDirection:"row",gap:3.2*e},metaStrong:{fontSize:3.1*e,fontWeight:700,lineHeight:1.25,letterSpacing:-.025*e},
  tableHead:{flexDirection:"row",backgroundColor:blue,color:"#fff",borderTopLeftRadius:2*e,borderTopRightRadius:2*e,minHeight:1.84*3.1*e,alignItems:"center",fontSize:3.1*e,fontWeight:700,lineHeight:1.03},
  tableRow:{flexDirection:"row",backgroundColor:"#f1f5f9",minHeight:2.04*3.1*e,alignItems:"center",fontSize:3.1*e,lineHeight:1.03},
  nextRow:{minHeight:2.84*3.1*e,borderTopWidth:1,borderTopColor:"#c8d2d9"},
  lastRow:{borderBottomLeftRadius:2*e,borderBottomRightRadius:2*e},
  service:{width:"40.2%",paddingLeft:1.13*3.1*e,paddingRight:.2*3.1*e,fontWeight:700},staff:{width:"21%",paddingRight:.5*e},qty:{width:"12%",textAlign:"center"},amount:{width:"26.8%",textAlign:"right",paddingRight:.75*3.1*e},
  itemDiscount:{fontSize:1.8*e,fontWeight:400,color:"#34415a",marginTop:.5*e,marginBottom:.5*e},
  summary:{marginVertical:3*e,paddingTop:1.7*e,paddingHorizontal:4.2*e,paddingBottom:e,borderWidth:.15*e,borderColor:"#ffffff65",borderRadius:2.2*e},
  summaryRow:{minHeight:4.65*e,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:e,fontSize:3.2*e,lineHeight:1.35},
  total:{borderTopWidth:.18*e,borderTopColor:"#272957",marginTop:.9*e,minHeight:8*e,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:e,color:blue,fontWeight:700},
  totalLabel:{fontSize:4.7*e},totalValue:{fontSize:5.2*e,textAlign:"right"},
  payment:{flexDirection:"row",alignItems:"center",paddingLeft:1.4*e,paddingRight:.6*e,gap:3*e},
  paymentText:{flex:1,minWidth:0},paymentTitle:{fontSize:3.2*e,lineHeight:1.25,fontWeight:700},paymentDate:{fontSize:2.85*e,lineHeight:1.35,color:"#282e36"},
  paid:{flexDirection:"row",alignItems:"center",gap:1.4*e,paddingVertical:e,paddingHorizontal:2.3*e,backgroundColor:"#d6eed6",borderRadius:2*e,color:"#06410d",fontWeight:700,fontSize:3.2*e},
  divider:{flexDirection:"row",alignItems:"center",marginTop:3.4*e,marginHorizontal:1.6*e,gap:2.2*e},rule:{flex:1,height:.26*e,backgroundColor:blue},
  thanks:{fontSize:4.35*e,fontWeight:700,fontStyle:"italic",textAlign:"center",color:blue,marginTop:.73*4.35*e,marginBottom:.45*4.35*e},
  footer:{textAlign:"center",fontSize:2*e,lineHeight:1.5,color:"#3d4d5a",marginTop:e},
  pageNumber:{position:"absolute",bottom:14,right:28,fontSize:8,color:"#657383"},
});
function Icon({kind,size=5*e}:{kind:"user"|"invoice"|"calendar"|"card"|"check"|"rule";size?:number}) {
  return <Svg width={kind==="rule"?4.2*e:size} height={kind==="rule"?2.5*e:size} viewBox={kind==="card"?"0 0 26 26":kind==="rule"?"0 0 25 15":"0 0 24 24"}>
    {kind==="user"?<><Circle cx="12" cy="7" r="4.7" stroke={blue} strokeWidth={2} fill="none"/><Path d="M2.5 22v-2a5 5 0 0 1 5-5h9a5 5 0 0 1 5 5v2z" stroke={blue} strokeWidth={2} fill="none"/></>:
      kind==="invoice"?<Path d="M5 3h10l5 5v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM14 3v6h6M8 12h7M8 16h7" stroke={blue} strokeWidth={2} fill="none"/>:
      kind==="calendar"?<><Rect x="2.5" y="5" width="19" height="16" rx="2.5" stroke={blue} strokeWidth={2} fill="none"/><Path d="M7 2v5m10-5v5m-5 6h.1m3.9 0h.1M8 16.5h.1m3.9 0h.1" stroke={blue} strokeWidth={2} strokeLinecap="round"/></>:
      kind==="card"?<><Rect x="1.5" y="5" width="23" height="16" rx="2.5" stroke={blue} strokeWidth={2} fill="none"/><Path d="M2 10h22M6 15.5h3" stroke={blue} strokeWidth={2}/><Circle cx="19" cy="15.5" r=".45" fill={blue}/></>:
      kind==="check"?<Path d="m4 12 5 5L21 6" stroke="#06410d" strokeWidth={2.6} fill="none" strokeLinecap="round"/>:
      <Path d="M3 12l9-9m2 9 9-9" stroke={blue} strokeWidth={5} strokeLinecap="round"/>}
  </Svg>;
}
export function InvoicePdf({receipt,headerImage}:{receipt:ReceiptDocument;headerImage?:Buffer}) {
  const logo=receiptLogo(receipt.business.logo);
  return <Document title={`Invoice ${receipt.invoice}`} author={receipt.business.name} subject="Customer invoice"><Page size="A4" style={styles.page}><View style={styles.card}>
    {receipt.business.headerArtwork==="aniq"&&headerImage?<View style={styles.artwork} wrap={false}><Image src={{data:headerImage,format:"png"}} style={styles.headerImage}/></View>:
      <View style={styles.header} wrap={false}>{logo?<Image src={logo} style={styles.logo}/>:<Text style={styles.brand}>{receipt.business.name}</Text>}{[receipt.business.address,receipt.business.phone,receipt.business.email].filter(Boolean).map((text,i)=><Text key={i} style={styles.contact}>{text}</Text>)}</View>}
    <View style={styles.details} wrap={false}>
      <View style={styles.detailBox}><Icon kind="user"/><View style={styles.detailText}><Text style={styles.small}>Billed to</Text><Text style={styles.strong}>{receipt.customer}</Text>{receipt.customerPhone&&<Text style={styles.phone}>{receipt.customerPhone}</Text>}</View></View>
      <View style={[styles.detailBox,styles.detailMeta]}>
        <View style={styles.metaRow}><Icon kind="invoice"/><View style={styles.detailText}><Text style={styles.small}>Invoice No.</Text><Text style={[styles.metaStrong,{fontSize:3.1*e*receiptInvoiceScale(receipt.invoice)}]}>{receipt.invoice}</Text></View></View>
        <View style={styles.metaRow}><Icon kind="calendar"/><View style={styles.detailText}><Text style={styles.small}>Date</Text><Text style={styles.metaStrong}>{receiptDate(receipt.createdAt)}</Text></View></View>
      </View>
    </View>
    <View style={styles.tableHead} wrap={false}><View style={styles.service}><Text>Service</Text></View><View style={styles.staff}><Text>Staff</Text></View><View style={styles.qty}><Text>Qty</Text></View><View style={styles.amount}><Text>Amount</Text></View></View>
    {receipt.lines.map((line,index)=><View style={[styles.tableRow,...(index?[styles.nextRow]:[]),...(index===receipt.lines.length-1?[styles.lastRow]:[])]} key={index} wrap={false}><View style={styles.service}><Text>{receiptServiceDisplayName(line.name)}</Text>{line.discount&&<Text style={styles.itemDiscount}>Discount: {invoiceDiscountLabel(line.discount.value,line.discount,receiptMoney)}{line.quantity>1?" each":""}</Text>}</View><View style={styles.staff}><Text>{line.staff||"—"}</Text></View><View style={styles.qty}><Text>{line.quantity}</Text></View><View style={styles.amount}><Text>{receiptMoney(line.amount)}</Text></View></View>)}
    <View wrap={false}>
      <View style={styles.summary}>{receiptTotals(receipt).map(([label,value])=><View style={styles.summaryRow} key={label}><Text>{label}</Text><Text>{receiptTotalDisplay(receipt,label,value)}</Text></View>)}<View style={styles.total}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalValue}>{receiptMoney(receipt.total)}</Text></View></View>
      <View style={styles.payment}><Icon kind="card" size={6.2*e}/><View style={styles.paymentText}><Text style={styles.paymentTitle}>{receiptPaymentLabel(receipt.paymentMethod)}</Text><Text style={styles.paymentDate}>{receiptDate(receipt.paidAt||receipt.createdAt,true)}</Text></View><View style={[styles.paid,...(receipt.outstanding>0?[{backgroundColor:"#fff0ce",color:"#754913"}]:[])]}>{receipt.outstanding===0&&<Icon kind="check" size={4.4*e}/>}<Text>{receipt.outstanding>0?receipt.paid>0?"Partial":"Unpaid":"Paid"}</Text></View></View>
      {receipt.outstanding>0&&<Text style={styles.footer}>Paid: {receiptMoney(receipt.paid)} · Outstanding: {receiptMoney(receipt.outstanding)}</Text>}
      {(receipt.payments?.length??0)>1&&<Text style={styles.footer}>{receipt.payments!.map(payment=>`${payment.method}: ${receiptMoney(payment.amount)}`).join(" · ")}</Text>}
      {receipt.gstNumber&&<Text style={styles.footer}>GST: {receipt.gstNumber}</Text>}
      <View style={styles.divider}><View style={styles.rule}/><Icon kind="rule"/><View style={styles.rule}/></View>
      <Text style={styles.thanks}>Thank you! Visit again.</Text>
    </View>
    {receipt.footer.filter(Boolean).map((text,index)=><Text key={index} style={styles.footer}>{text}</Text>)}
  </View><Text style={styles.pageNumber} render={({pageNumber,totalPages})=>totalPages>1?`${pageNumber} / ${totalPages}`:""} fixed/></Page></Document>;
}
export async function invoicePdfBuffer(receipt:ReceiptDocument){
  // Pass bytes explicitly: a Windows drive path can otherwise be treated as a URL by the image resolver.
  const headerImage=receipt.business.headerArtwork==="aniq"?await readFile(path.join(process.cwd(),"public/invoice-header.png")):undefined;
  return renderToBuffer(<InvoicePdf receipt={receipt} headerImage={headerImage}/>);
}
