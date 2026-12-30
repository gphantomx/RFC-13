import {NextRequest} from "next/server"
import {database} from "../../../lib/accounts.mjs"
import {identity} from "../../../lib/portal.mjs"
import {workbook} from "../../../lib/export.mjs"
export async function GET(req:NextRequest){
 const d=database()
 try{
  const m=identity(d,req.cookies.get("rfc_session")?.value||"")
  const params=Object.fromEntries(req.nextUrl.searchParams)
  const bytes=await workbook(d,m,params)
  return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":"attachment; filename=RFC13-"+params.kind+".xlsx","Cache-Control":"no-store"}})
 }catch{return new Response("Unable to export this report.",{status:403})}finally{d.close()}
}
