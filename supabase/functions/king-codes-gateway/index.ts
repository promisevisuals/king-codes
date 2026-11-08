// Deployed King Codes gateway (version 3).
// PINs are salted and derived with PBKDF2-SHA256 (150,000 iterations).
// Eight FAILED attempts per code/IP pair within 15 minutes trigger a 15-minute lockout.
import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin=createClient(url,service,{auth:{persistSession:false}});
async function derive(pin:string,salt:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:150000,hash:"SHA-256"},key,256);return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("");}
const validPin=(p:unknown):p is string=>typeof p==="string"&&/^[0-9]{4,8}$/.test(p);
async function userFrom(req:Request){const auth=req.headers.get("Authorization")||"";if(!auth.startsWith("Bearer "))return null;const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});const {data,error}=await client.auth.getUser();return error?null:data.user;}
async function requireAdmin(req:Request){const user=await userFrom(req);return user?.app_metadata?.role==="admin"?user:null;}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 let input:Record<string,unknown>;try{input=await req.json();}catch{return reply({error:"Invalid request"},400);}
 if(input.action==="resolve"){
  const id=typeof input.id==="string"?input.id:"",pin=input.pin;
  if(!/^[0-9a-f-]{36}$/i.test(id)||!validPin(pin))return reply({error:"Enter a valid code and 4–8 digit PIN."},400);
  // Trust only the edge proxy IP header; never accept a client-supplied X-Forwarded-For value.
  const ip=req.headers.get("cf-connecting-ip")||"unknown";
  const ipKey=await derive(ip,"king-codes-ip-limit-v1");
  const {data,error}=await admin.from("king_codes_codes").select("id,user_id,label,payload,pin_hash").eq("id",id).eq("code_type","protected").not("pin_hash","is",null).maybeSingle();
  if(error||!data)return reply({error:"This protected code is unavailable."},404);
  const [salt,expected]=String(data.pin_hash).split(":"),ok=!!salt&&!!expected&&await derive(pin,salt)===expected;
  const {data:attemptAllowed,error:logError}=await admin.rpc("king_codes_record_pin_attempt",{p_code_id:id,p_ip_hash:ipKey,p_succeeded:ok});
  if(logError||typeof attemptAllowed!=="boolean")return reply({error:"PIN verification is temporarily unavailable."},503);
  if(!attemptAllowed)return reply({error:"Too many incorrect attempts. Please wait 15 minutes before trying again."},429);
  if(!ok)return reply({error:"Incorrect PIN."},403);
  await admin.from("king_codes_analytics_events").insert({owner_id:data.user_id,code_id:id,event_type:"unlock",metadata:{source:"protected_link"}});
  return reply({label:data.label,payload:data.payload});
 }
 if(input.action==="create-protected"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to create a protected code."},401);
  const label=typeof input.label==="string"?input.label.slice(0,80).trim():"",payload=typeof input.payload==="string"?input.payload.slice(0,4000):"",pin=input.pin;
  if(!label||!payload||!validPin(pin))return reply({error:"Add a label, message and a 4–8 digit PIN."},400);
  const salt=crypto.randomUUID(),pinHash=salt+":"+await derive(pin,salt);
  const {data,error}=await admin.from("king_codes_codes").insert({user_id:user.id,label,code_type:"protected",payload,pin_hash:pinHash}).select("id,label,created_at").single();
  if(error||!data)return reply({error:"Could not save the protected code."},500);
  return reply(data);
 }
 if(input.action==="billing-config"){
  const {data,error}=await admin.from("king_codes_billing_config").select("pro_monthly_ngn,pro_yearly_ngn,business_monthly_ngn,business_yearly_ngn,business_employee_limit,grace_period_days,monthly_days,yearly_days,payment_enabled,bank_name,account_name,account_number").eq("id",true).single();
  if(error||!data)return reply({error:"Pricing is temporarily unavailable."},500);
  if(!data.payment_enabled){data.bank_name=null;data.account_name=null;data.account_number=null;}
  return reply(data);
 }
 if(input.action==="admin-list-payments"){
  const user=await requireAdmin(req);if(!user)return reply({error:"Administrator access required."},403);
  const {data,error}=await admin.from("king_codes_payment_requests").select("id,user_id,plan,billing_period,amount,payment_reference,status,created_at").eq("status","pending").order("created_at",{ascending:true}).limit(100);
  if(error)return reply({error:"Could not load payment requests."},500);return reply({requests:data||[]});
 }
 if(input.action==="admin-review-payment"){
  const user=await requireAdmin(req);if(!user)return reply({error:"Administrator access required."},403);
  const id=typeof input.id==="string"?input.id:"",decision=input.decision;
  if(!/^[0-9a-f-]{36}$/i.test(id)||!["approved","rejected"].includes(String(decision)))return reply({error:"Invalid review request."},400);
  const {data:request,error:readError}=await admin.from("king_codes_payment_requests").select("id,user_id,plan,billing_period,amount,status").eq("id",id).maybeSingle();
  if(readError||!request)return reply({error:"Payment request not found."},404);if(request.status!=="pending")return reply({error:"This payment request has already been reviewed."},409);
  if(decision==="approved"){
   const {data:cfg,error:cfgError}=await admin.from("king_codes_billing_config").select("pro_monthly_ngn,pro_yearly_ngn,business_monthly_ngn,business_yearly_ngn,monthly_days,yearly_days,grace_period_days,payment_enabled").eq("id",true).single();
   if(cfgError||!cfg||!cfg.payment_enabled)return reply({error:"Payments are not enabled; this request cannot activate a subscription."},409);
   const expected=request.plan==="pro"?(request.billing_period==="yearly"?cfg.pro_yearly_ngn:cfg.pro_monthly_ngn):(request.billing_period==="yearly"?cfg.business_yearly_ngn:cfg.business_monthly_ngn);
   if(Number(request.amount)!==Number(expected))return reply({error:"The submitted amount does not match the approved price."},409);
   const start=new Date(),expiry=new Date(start.getTime()+(request.billing_period==="yearly"?cfg.yearly_days:cfg.monthly_days)*86400000),grace=new Date(expiry.getTime()+cfg.grace_period_days*86400000);
   const {error:subError}=await admin.from("king_codes_subscriptions").upsert({user_id:request.user_id,plan:request.plan,status:"active",billing_period:request.billing_period,starts_at:start.toISOString(),expires_at:expiry.toISOString(),grace_until:grace.toISOString(),updated_at:start.toISOString()});
   if(subError)return reply({error:"Subscription activation failed; payment request remains pending for safe retry."},500);
  }
  const {error:updateError}=await admin.from("king_codes_payment_requests").update({status:decision,reviewed_at:new Date().toISOString()}).eq("id",id).eq("status","pending");
  if(updateError)return reply({error:"Subscription was activated but payment request status needs administrator reconciliation."},500);return reply({ok:true,status:decision,reviewed_by:user.id});
 }
 return reply({error:"Unknown action."},400);
});