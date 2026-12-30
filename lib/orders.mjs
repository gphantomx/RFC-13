import {random} from "./accounts.mjs"
import {check,contact,transaction,one,run,queue,log} from "./portal.mjs"
import {saleUnits} from "../app/sales.mjs"

export async function order(d,m,b){
 check(m.level!=="Admin")
 const {name,phone,email}=contact(b)
 check(["Pass","Donation"].includes(b.type)&&["QR","Link"].includes(b.method),"Choose a product and payment method.")
 const units=saleUnits(b.type,Number(b.value))
 check(units<=10000,"Maximum 10,000 units per order.")
 const provider=process.env.RFC_PAYMENTS
 check(["sandbox","razorpay-test"].includes(provider),"Payments are disabled. Configure a test provider first.")
 const id="RFC13-"+(b.type==="Pass"?"P":"D")+"-"+random().slice(0,20)
 const qr=b.method==="QR",created=Date.now(),expires=created+(qr?1200:172800)*1000
 run(d,"INSERT INTO orders(id,owner,name,phone,email,type,units,method,status,created,expires,provider) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",id,m.id,name,phone,email,b.type,units,b.method,"Pending",created,expires,provider)
 if(provider==="sandbox"){
  const key=random()
  run(d,"UPDATE orders SET remote=?,url=? WHERE id=?",key,"/checkout?code="+key,id)
 }else{
  try{
   const key=process.env.RAZORPAY_KEY_ID,secret=process.env.RAZORPAY_KEY_SECRET
   check(key?.startsWith("rzp_test_")&&secret&&process.env.RAZORPAY_WEBHOOK_SECRET)
   const amount=units*10000
   const data=qr?{type:"upi_qr",name:"RFC 13",usage:"single_use",fixed_amount:true,payment_amount:amount,close_by:Math.floor(expires/1000)}:{amount,currency:"INR",reference_id:id,description:"RFC 13 "+b.type,expire_by:Math.floor(expires/1000),accept_partial:false}
   const res=await fetch("https://api.razorpay.com/v1/"+(qr?"payments/qr_codes":"payment_links"),{method:"POST",headers:{authorization:"Basic "+Buffer.from(key+":"+secret).toString("base64"),"content-type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(12000)})
   const result=await res.json()
   const url=qr?result.image_url:result.short_url
   check(res.ok&&result.id&&url?.startsWith("https://"))
   run(d,"UPDATE orders SET remote=?,url=? WHERE id=?",result.id,url,id)
  }catch{
   run(d,"UPDATE orders SET status='Failed' WHERE id=?",id)
   throw Error("Payment setup failed. Check the test provider configuration.")
  }
 }
 log(d,m.id,"Order created",id)
 return id
}
export function settle(d,remote,provider,payment,amount,when){
 return transaction(d,()=>{
  const row=one(d,"SELECT * FROM orders WHERE remote=? AND provider=?",remote,provider)
  check(row&&row.units*10000===amount,"Payment amount mismatch.")
  if(row.status==="Paid"||row.status==="Refunded")return row.id
  check(row.status==="Pending"&&when<=row.expires,"Order expired or closed.")
  const token=random()
  run(d,"UPDATE orders SET status='Paid',paid=?,payment=?,token=? WHERE id=?",when,payment,token,row.id)
  queue(d,row.email,"RFC 13 "+(row.type==="Pass"?"group pass":"receipt"),"Your document: "+(process.env.RFC_BASE_URL||"http://127.0.0.1:3014")+"/checkout?ticket="+token)
  log(d,provider,"Payment confirmed",row.id)
  return row.id
 })
}
export function refund(d,payment,amount){
 return transaction(d,()=>{
  const row=one(d,"SELECT * FROM orders WHERE provider='razorpay-test' AND payment=?",payment)
  if(!row||row.status!=="Paid"||row.units*10000!==amount)return
  run(d,"UPDATE orders SET status='Refunded' WHERE id=?",row.id)
  log(d,"razorpay-test","Full refund",row.id)
 })
}
export function gate(d,m,b){
 check(m.scanner||m.level==="Admin")
 return transaction(d,()=>{
  const token=String(b.code).split("ticket=").pop().trim()
  const row=one(d,"SELECT id,name,units,used FROM orders WHERE token=? AND status='Paid' AND type='Pass'",token)
  check(row,"No valid paid pass found.")
  if(b.action==="admit"){
   const n=Number(b.count)
   check(Number.isInteger(n)&&n>0&&n<=row.units-row.used,"Check the remaining places.")
   run(d,"UPDATE orders SET used=used+? WHERE id=?",n,row.id)
   row.used+=n
   log(d,m.id,"Admitted "+n,row.id)
  }
  return row
 })
}
