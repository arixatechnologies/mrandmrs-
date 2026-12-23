import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { ReceiptDocument } from "@/lib/invoice-receipts";

const styles=StyleSheet.create({page:{padding:36,fontFamily:"Helvetica",fontSize:10,color:"#162b40"},heading:{fontSize:21,marginBottom:8},muted:{color:"#5c6b79",marginBottom:4},section:{marginTop:16,marginBottom:12},row:{flexDirection:"row",borderBottomWidth:1,borderBottomColor:"#e0e3e8",paddingVertical:9},item:{width:"52%",paddingRight:10},qty:{width:"10%",textAlign:"right"},amount:{width:"19%",textAlign:"right"},tableHead:{backgroundColor:"#f4f5f9",fontFamily:"Helvetica-Bold"},total:{marginLeft:"45%",marginTop:16},label:{width:"60%"},value:{width:"40%",textAlign:"right"},footer:{marginTop:20,color:"#5c6b79"},pageNumber:{position:"absolute",bottom:20,right:36,fontSize:9,color:"#5c6b79"}});
const amount=(value:number)=>"INR "+value.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export function InvoicePdf({receipt}:{receipt:ReceiptDocument}) {
  const totals:[string,number][]=[["Subtotal",receipt.subtotal],["Discount",receipt.discount],["Tax",receipt.tax],["Tips",receipt.tips],["Charges",receipt.charges],["Round off",receipt.roundOff],["Total",receipt.total],["Paid",receipt.paid],["Outstanding",receipt.outstanding]];
  return <Document title={`Invoice ${receipt.invoice}`} author={receipt.business.name}><Page size="A4" style={styles.page}>
    <Text style={styles.heading}>{receipt.business.name}</Text>
    {[receipt.business.address,receipt.business.phone,receipt.business.email].filter(Boolean).map((text,index)=><Text key={index} style={styles.muted}>{text}</Text>)}
    <View style={styles.section}><Text>INVOICE: {receipt.invoice}</Text><Text>Date: {new Date(receipt.createdAt).toLocaleString("en-GB",{timeZone:"Asia/Kolkata"})}</Text><Text>Bill to: {receipt.customer}</Text>{receipt.gstNumber&&<Text>GST: {receipt.gstNumber}</Text>}<Text>Payment status: PAID</Text></View>
    <View style={[styles.row,styles.tableHead]} fixed><Text style={styles.item}>Item</Text><Text style={styles.qty}>Qty</Text><Text style={styles.amount}>Unit price</Text><Text style={styles.amount}>Amount</Text></View>
    {receipt.lines.map((line,index)=><View style={styles.row} key={index} wrap={false}><Text style={styles.item}>{line.name}</Text><Text style={styles.qty}>{line.quantity}</Text><Text style={styles.amount}>{amount(line.price)}</Text><Text style={styles.amount}>{amount(line.amount)}</Text></View>)}
    <View style={styles.total} wrap={false}>{totals.map(([label,value])=><View key={label} style={styles.row}><Text style={styles.label}>{label}</Text><Text style={styles.value}>{amount(value)}</Text></View>)}</View>
    {receipt.footer.filter(Boolean).map((text,index)=><Text key={index} style={styles.footer}>{text}</Text>)}
    <Text style={styles.pageNumber} render={({pageNumber,totalPages})=>`${pageNumber} / ${totalPages}`} fixed/>
  </Page></Document>;
}
export async function invoicePdfBuffer(receipt:ReceiptDocument){return renderToBuffer(<InvoicePdf receipt={receipt}/>);}
