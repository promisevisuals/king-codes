import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin=createClient(url,service,{auth:{persistSession:false}});
async function derive(pin:string,salt:string){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(pin),"PBKDF2",false,["deriveBits"]);const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:150000,hash:"SHA-256"},key,256);return [...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,"0")).join("");}
const validPin=(p:unknown):p is string=>typeof p==="string"&&/^[0-9]{4,8}$/.test(p);
async function userFrom(req:Request){const auth=req.headers.get("Authorization")||"";if(!auth.startsWith("Bearer "))return null;const client=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});const {data,error}=await client.auth.getUser();return error?null:data.user;}
async function requireAdmin(req:Request){const user=await userFrom(req);return user?.app_metadata?.role==="admin"?user:null;}
async function clientIpHash(req:Request){
 const cf=req.headers.get("cf-connecting-ip")?.trim();
 const forwarded=req.headers.get("x-forwarded-for")?.split(",").map(x=>x.trim()).filter(Boolean);
 const ip=cf||(forwarded?.length?forwarded[forwarded.length-1]:null);
 if(!ip||ip.length>64||!(/^[0-9a-fA-F:.]+$/.test(ip)))return null;
 return await derive(ip,"king-codes-ip-limit-v1");
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 let input:Record<string,unknown>;try{input=await req.json();}catch{return reply({error:"Invalid request"},400);}
 if(input.action==="signup-email-otp"){
  const email=typeof input.email==="string"?input.email.trim().toLowerCase():"",password=typeof input.password==="string"?input.password:"",fullName=typeof input.full_name==="string"?input.full_name.trim().slice(0,100):"";
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<6||!fullName)return reply({error:"Enter your name, a valid email and a password of at least 6 characters."},400);
  const resendKey=Deno.env.get("RESEND_API_KEY");if(!resendKey)return reply({error:"Email OTP is not configured yet. Add the Resend API key to King Codes server secrets."},503);
  const {data,error}=await admin.auth.admin.generateLink({type:"signup",email,password,options:{data:{full_name:fullName}}});
  if(error||!data?.properties?.email_otp)return reply({error:error?.message||"Could not create verification code."},400);
  const otp=String(data.properties.email_otp);
  const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+resendKey,"Content-Type":"application/json"},body:JSON.stringify({from:"King Codes <no-reply@beaconhillacademy.com.ng>",to:[email],subject:"Your King Codes verification code",html:`<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:28px;color:#171717"><h2>Verify your King Codes account</h2><p>Enter this one-time code to finish creating your account:</p><div style="font-size:32px;font-weight:700;letter-spacing:10px;padding:18px 0">${otp}</div><p>This code expires shortly. If you did not request it, ignore this email.</p></div>`})});
  if(!sent.ok)return reply({error:"We could not deliver the verification email. Please try again shortly."},502);
  return reply({pending:true});
 }

 if(input.action==="create-dynamic"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to create a dynamic QR."},401);
  const {data:sub}=await admin.from("king_codes_subscriptions").select("plan,status,expires_at,grace_until").eq("user_id",user.id).maybeSingle();
  const expiry=sub?.grace_until||sub?.expires_at;
  const paid=!!sub&&sub.status==="active"&&!!expiry&&new Date(expiry).getTime()>Date.now()&&["pro","business"].includes(sub.plan);
  if(user.app_metadata?.role!=="admin"&&!paid)return reply({error:"Dynamic QR codes are a Pro feature. Upgrade to continue."},403);
  const label=typeof input.label==="string"?input.label.trim().slice(0,80):"Dynamic QR";
  const destination=typeof input.destination_url==="string"?input.destination_url.trim():"";
  let parsed:URL;try{parsed=new URL(destination);}catch{return reply({error:"Enter a valid destination URL."},400);}
  if(!["http:","https:"].includes(parsed.protocol))return reply({error:"Only HTTP and HTTPS destination links are supported."},400);
  const maxScans=input.max_scans===null||input.max_scans===undefined||input.max_scans===""?null:Number(input.max_scans);
  if(maxScans!==null&&(!Number.isInteger(maxScans)||maxScans<1||maxScans>1000000))return reply({error:"Scan limit must be a whole number between 1 and 1,000,000."},400);
  let expiresAt:string|null=null;
  if(typeof input.expires_at==="string"&&input.expires_at.trim()){const d=new Date(input.expires_at);if(Number.isNaN(d.getTime())||d.getTime()<=Date.now())return reply({error:"Expiry must be a future date and time."},400);expiresAt=d.toISOString();}
  const bytes=crypto.getRandomValues(new Uint8Array(9));const slug=btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
  const {data,error}=await admin.from("king_codes_dynamic_links").insert({user_id:user.id,slug,label:label||"Dynamic QR",destination_url:parsed.toString(),max_scans:maxScans,expires_at:expiresAt}).select("id,slug,label,destination_url,max_scans,expires_at,scan_count,created_at").single();
  if(error||!data)return reply({error:"Could not create dynamic QR. Please try again."},500);
  return reply({...data,short_url:"https://king-codes.vercel.app/r/"+slug});
 }

 if(input.action==="update-dynamic"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to update this dynamic QR."},401);
  const id=typeof input.id==="string"?input.id:"",destination=typeof input.destination_url==="string"?input.destination_url.trim():"",label=typeof input.label==="string"?input.label.trim().slice(0,80):"";
  if(!/^[0-9a-f-]{36}$/i.test(id))return reply({error:"Invalid dynamic QR."},400);
  let parsed:URL;try{parsed=new URL(destination);}catch{return reply({error:"Enter a valid destination URL."},400);}
  if(!["http:","https:"].includes(parsed.protocol))return reply({error:"Only HTTP and HTTPS links are supported."},400);
  const {data,error}=await admin.from("king_codes_dynamic_links").update({destination_url:parsed.toString(),label:label||"Dynamic QR"}).eq("id",id).eq("user_id",user.id).select("id,slug,label,destination_url,max_scans,expires_at,scan_count,created_at").maybeSingle();
  if(error||!data)return reply({error:"Could not update this dynamic QR."},404);
  return reply({...data,short_url:"https://king-codes.vercel.app/r/"+data.slug});
 }
 if(input.action==="resolve-dynamic"){
  const slug=typeof input.slug==="string"?input.slug:"";
  if(!/^[A-Za-z0-9_-]{8,24}$/.test(slug))return reply({error:"This dynamic QR link is invalid."},400);
  const {data,error}=await admin.rpc("king_codes_resolve_dynamic_link",{p_slug:slug});
  if(error||!data)return reply({error:"This dynamic QR link is temporarily unavailable."},503);
  if(!data.ok){const messages:Record<string,string>={not_found:"This dynamic QR link was not found.",disabled:"This dynamic QR link has been disabled.",expired:"This dynamic QR link has expired.",limit_reached:"This dynamic QR link has reached its scan limit."};return reply({error:messages[data.reason]||"This dynamic QR link is unavailable."},data.reason==="not_found"?404:410);}
  await admin.from("king_codes_analytics_events").insert({owner_id:data.user_id,event_type:"scan",metadata:{source:"dynamic_qr",dynamic_link_id:data.id,scan_count:data.scan_count}});
  return reply({redirect_url:data.destination_url,scan_count:data.scan_count});
 }
 if(input.action==="create-protected-barcode"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to create a protected barcode."},401);
  const {data:sub}=await admin.from("king_codes_subscriptions").select("plan,status,expires_at,grace_until").eq("user_id",user.id).maybeSingle();
  const expiry=sub?.grace_until||sub?.expires_at,paid=!!sub&&sub.status==="active"&&!!expiry&&new Date(expiry).getTime()>Date.now()&&["pro","business"].includes(sub.plan);
  if(user.app_metadata?.role!=="admin"&&!paid)return reply({error:"Protected barcodes are a Pro feature."},403);
  const label=typeof input.label==="string"?input.label.trim().slice(0,80):"",payload=typeof input.payload==="string"?input.payload.slice(0,4000):"",pin=input.pin;
  if(!label||!payload||!validPin(pin))return reply({error:"Add a label, message and a 4–8 digit PIN."},400);
  const id=crypto.randomUUID(),salt=crypto.randomUUID(),pinHash=salt+":"+await derive(pin,salt);
  const {error}=await admin.from("king_codes_codes").insert({id,user_id:user.id,label,code_type:"protected_barcode",payload,pin_hash:pinHash});
  if(error)return reply({error:"Could not create the protected barcode."},500);
  return reply({id,label});
 }
 if(input.action==="resolve-barcode"){
  const id=typeof input.id==="string"?input.id:"",pin=input.pin;
  if(!/^[0-9a-f-]{36}$/i.test(id)||!validPin(pin))return reply({error:"Enter the barcode number and a valid 4–8 digit PIN."},400);
  const ipKey=await clientIpHash(req);if(!ipKey)return reply({error:"PIN verification is temporarily unavailable because the request address could not be verified. Please retry."},503);
  const {data,error}=await admin.from("king_codes_codes").select("id,user_id,label,payload,pin_hash").eq("id",id).eq("code_type","protected_barcode").not("pin_hash","is",null).maybeSingle();
  if(error||!data)return reply({error:"This protected barcode was not found."},404);
  const [salt,expected]=String(data.pin_hash).split(":"),ok=!!salt&&!!expected&&await derive(pin,salt)===expected;
  const {data:attemptAllowed,error:logError}=await admin.rpc("king_codes_record_pin_attempt",{p_code_id:id,p_ip_hash:ipKey,p_succeeded:ok});
  if(logError||typeof attemptAllowed!=="boolean")return reply({error:"PIN verification is temporarily unavailable."},503);
  if(!attemptAllowed)return reply({error:"Too many incorrect attempts. Please wait 15 minutes before trying again."},429);
  if(!ok)return reply({error:"Incorrect PIN."},403);
  await admin.from("king_codes_analytics_events").insert({owner_id:data.user_id,code_id:id,event_type:"unlock",metadata:{source:"protected_barcode"}});
  return reply({label:data.label,payload:data.payload});
 }
 if(input.action==="resolve"){
  const id=typeof input.id==="string"?input.id:"",pin=input.pin;
  if(!/^[0-9a-f-]{36}$/i.test(id)||!validPin(pin))return reply({error:"Enter a valid code and 4–8 digit PIN."},400);
  const ipKey=await clientIpHash(req);if(!ipKey)return reply({error:"PIN verification is temporarily unavailable because the request address could not be verified. Please retry."},503);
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
  const {data:sub}=await admin.from("king_codes_subscriptions").select("plan,status,expires_at,grace_until").eq("user_id",user.id).maybeSingle();
  const expiry=sub?.grace_until||sub?.expires_at,paid=!!sub&&sub.status==="active"&&!!expiry&&new Date(expiry).getTime()>Date.now()&&["pro","business"].includes(sub.plan);
  if(user.app_metadata?.role!=="admin"&&!paid)return reply({error:"PIN-protected codes are a Pro feature. Upgrade to continue."},403);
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

 if(input.action==="submit-payment"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to submit a payment request."},401);
  const plan=String(input.plan||""),period=String(input.billing_period||""),amount=Number(input.amount),reference=typeof input.reference==="string"?input.reference.trim().slice(0,160):"";
  if(!["pro","business"].includes(plan)||!["monthly","yearly"].includes(period)||!Number.isInteger(amount)||amount<1||!reference)return reply({error:"Enter valid payment details."},400);
  const {data:cfg}=await admin.from("king_codes_billing_config").select("pro_monthly_ngn,pro_yearly_ngn,business_monthly_ngn,business_yearly_ngn,payment_enabled").eq("id",true).single();
  if(!cfg?.payment_enabled)return reply({error:"Payment submissions are disabled."},403);
  const expected=plan==="pro"?(period==="yearly"?cfg.pro_yearly_ngn:cfg.pro_monthly_ngn):(period==="yearly"?cfg.business_yearly_ngn:cfg.business_monthly_ngn);
  if(amount!==Number(expected))return reply({error:"Amount does not match the current plan price."},400);
  const {data:request,error}=await admin.from("king_codes_payment_requests").insert({user_id:user.id,plan,billing_period:period,amount,payment_reference:reference}).select("id,plan,billing_period,amount,payment_reference,status,created_at").single();
  if(error||!request)return reply({error:"Could not submit your payment request."},500);
  const resendKey=Deno.env.get("RESEND_API_KEY");
  if(resendKey){
   const profile=await admin.from("king_codes_profiles").select("display_name").eq("user_id",user.id).maybeSingle();
   const who=profile.data?.display_name||user.user_metadata?.full_name||"King Codes customer";
   const date=new Date(request.created_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"});
   const safeRef=reference.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
   const html=`<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:28px;color:#171717"><h2>New King Codes payment request</h2><p>A customer has submitted a payment request for your review.</p><p><b>Customer:</b> ${who}<br><b>Email:</b> ${user.email||"Not available"}<br><b>Plan:</b> ${plan.toUpperCase()} · ${period}<br><b>Amount:</b> ₦${amount.toLocaleString("en-NG")}<br><b>Payment reference:</b> ${safeRef}<br><b>Submitted:</b> ${date}</p><p><a href="https://king-codes.vercel.app">Open King Codes Admin</a></p></div>`;
   const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+resendKey,"Content-Type":"application/json"},body:JSON.stringify({from:"King Codes <no-reply@beaconhillacademy.com.ng>",to:["uchepromiseok@gmail.com"],subject:"New King Codes payment request · "+plan.toUpperCase()+" · ₦"+amount.toLocaleString("en-NG"),html,text:"New payment request\nCustomer: "+who+" ("+(user.email||"email unavailable")+")\nPlan: "+plan+" "+period+"\nAmount: NGN "+amount+"\nReference: "+reference+"\nSubmitted: "+date+"\nReview in the King Codes Admin Control Centre."})});
   if(!sent.ok)console.error("Payment notification email failed:",await sent.text());
  } else console.error("RESEND_API_KEY missing; payment notification email not sent.");
  return reply(request,201);
 }
 if(input.action==="create-support-ticket"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to contact support."},401);
  const subject=typeof input.subject==="string"?input.subject.trim().slice(0,120):"",message=typeof input.message==="string"?input.message.trim().slice(0,4000):"";
  if(subject.length<3||message.length<5)return reply({error:"Enter a subject and a message."},400);
  const {data,error}=await admin.from("king_codes_support_tickets").insert({user_id:user.id,subject,message}).select("id,status,created_at").single();
  if(error||!data)return reply({error:"Could not submit your support request."},500);return reply(data,201);
 }
 if(input.action==="admin-overview"){
  const user=await requireAdmin(req);if(!user)return reply({error:"Administrator access required."},403);
  const [{data:authData,error:authError},{data:profiles,error:profileError},{data:subscriptions,error:subError},{data:payments,error:paymentError},{data:tickets,error:ticketError}] = await Promise.all([
   admin.auth.admin.listUsers({page:1,perPage:100}),
   admin.from("king_codes_profiles").select("user_id,display_name,account_type"),
   admin.from("king_codes_subscriptions").select("user_id,plan,status,expires_at,billing_period,starts_at,grace_until"),
   admin.from("king_codes_payment_requests").select("id,user_id,plan,billing_period,amount,payment_reference,status,created_at,reviewed_at").order("created_at",{ascending:false}).limit(100),
   admin.from("king_codes_support_tickets").select("id,user_id,subject,message,status,admin_note,created_at,updated_at").order("created_at",{ascending:false}).limit(100)
  ]);
  if(authError||profileError||subError||paymentError||ticketError)return reply({error:"Could not load the complete admin overview."},500);
  const prof=new Map((profiles||[]).map(x=>[x.user_id,x])),subs=new Map((subscriptions||[]).map(x=>[x.user_id,x]));
  const users=(authData?.users||[]).map(x=>({id:x.id,email:x.email||"",created_at:x.created_at,last_sign_in_at:x.last_sign_in_at||null,role:x.app_metadata?.role||"user",display_name:prof.get(x.id)?.display_name||x.user_metadata?.full_name||"",account_type:prof.get(x.id)?.account_type||"individual",subscription:subs.get(x.id)||{plan:"free",status:"free",expires_at:null,billing_period:null,starts_at:null,grace_until:null}}));
  return reply({users,payments:payments||[],tickets:tickets||[],total_users:users.length});
 }
 if(input.action==="admin-set-subscription"){
  const user=await requireAdmin(req);if(!user)return reply({error:"Administrator access required."},403);
  const userId=typeof input.user_id==="string"?input.user_id:"",plan=String(input.plan||""),status=String(input.status||"");
  if(!/^[0-9a-f-]{36}$/i.test(userId)||!["free","pro","business"].includes(plan)||!["free","active","expired"].includes(status))return reply({error:"Invalid subscription update."},400);
  const now=new Date(),days=Math.max(1,Math.min(3650,Number(input.days)||30)),period=input.billing_period==="yearly"?"yearly":"monthly";
  const expires=plan==="free"||status!=="active"?null:new Date(now.getTime()+days*86400000).toISOString();
  const {error}=await admin.from("king_codes_subscriptions").upsert({user_id:userId,plan,status:plan==="free"?"free":status,billing_period:plan==="free"?null:period,starts_at:expires?now.toISOString():null,expires_at:expires,grace_until:expires,updated_at:now.toISOString()});
  if(error)return reply({error:"Could not update this subscription."},500);return reply({ok:true});
 }
 if(input.action==="admin-update-ticket"){
  const user=await requireAdmin(req);if(!user)return reply({error:"Administrator access required."},403);
  const id=typeof input.id==="string"?input.id:"",status=String(input.status||""),note=typeof input.admin_note==="string"?input.admin_note.trim().slice(0,2000):"";
  if(!/^[0-9a-f-]{36}$/i.test(id)||!["open","in_progress","resolved"].includes(status))return reply({error:"Invalid support update."},400);
  const {error}=await admin.from("king_codes_support_tickets").update({status,admin_note:note,updated_at:new Date().toISOString()}).eq("id",id);
  if(error)return reply({error:"Could not update this support request."},500);return reply({ok:true});
 }
 if(input.action==="admin-update-billing"){
  const user=await requireAdmin(req);if(!user)return reply({error:"Administrator access required."},403);
  const fields=["pro_monthly_ngn","pro_yearly_ngn","business_monthly_ngn","business_yearly_ngn"];
  const patch:Record<string,unknown>={updated_at:new Date().toISOString()};
  for(const key of fields){const n=Number(input[key]);if(!Number.isInteger(n)||n<1||n>100000000)return reply({error:"Enter valid plan prices."},400);patch[key]=n;}
  patch.payment_enabled=input.payment_enabled===true;
  for(const key of ["bank_name","account_name","account_number"]){const v=typeof input[key]==="string"?input[key].trim().slice(0,120):"";patch[key]=v||null;}
  const {error}=await admin.from("king_codes_billing_config").update(patch).eq("id",true);
  if(error)return reply({error:"Could not save billing settings."},500);return reply({ok:true});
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