import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:cors});
const url=Deno.env.get("SUPABASE_URL")!,anon=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin=createClient(url,service,{auth:{persistSession:false}});
// Deployment settings (set as Edge Function secrets). Defaults keep the current production behaviour.
const SITE_URL=(Deno.env.get("KING_CODES_SITE_URL")||"https://kingcodes.promisevisuals.com").replace(/\/$/,"");
const EMAIL_FROM=Deno.env.get("KING_CODES_EMAIL_FROM")||"King Codes <no-reply@beaconhillacademy.com.ng>";
const ADMIN_EMAIL=Deno.env.get("KING_CODES_ADMIN_EMAIL")||"uchepromiseok@gmail.com";
const deviceOf=(ua:string)=>/iPad/i.test(ua)?"iPad":/iPhone|iPod/i.test(ua)?"iPhone":/Android/i.test(ua)?(/Mobile/i.test(ua)?"Android phone":"Android tablet"):/Windows/i.test(ua)?"Windows computer":/Macintosh|Mac OS X/i.test(ua)?"Mac":/Linux|CrOS/i.test(ua)?"Linux / Chromebook":"Other";
const clean=(v:unknown,max=80)=>typeof v==="string"?v.replace(/[\u0000-\u001f]/g,"").trim().slice(0,max):"";
async function hasPlan(userId:string,plans:string[]){
 const {data:sub}=await admin.from("king_codes_subscriptions").select("plan,status,expires_at,grace_until").eq("user_id",userId).maybeSingle();
 const expiry=sub?.grace_until||sub?.expires_at;
 return !!sub&&sub.status==="active"&&!!expiry&&new Date(expiry).getTime()>Date.now()&&plans.includes(sub.plan);
}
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
  const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+resendKey,"Content-Type":"application/json"},body:JSON.stringify({from:EMAIL_FROM,to:[email],subject:"Your King Codes verification code",html:`<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:28px;color:#171717"><h2>Verify your King Codes account</h2><p>Enter this one-time code to finish creating your account:</p><div style="font-size:32px;font-weight:700;letter-spacing:10px;padding:18px 0">${otp}</div><p>This code expires shortly. If you did not request it, ignore this email.</p></div>`})});
  if(!sent.ok)return reply({error:"We could not deliver the verification email. Please try again shortly."},502);
  return reply({pending:true});
 }

 if(input.action==="create-sequential"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to create a sequential QR."},401);
  if(user.app_metadata?.role!=="admin"&&!await hasPlan(user.id,["pro","business"]))return reply({error:"Message series are a Pro feature. Upgrade to continue."},403);
  const label=typeof input.label==="string"?input.label.trim().slice(0,80):"Sequential QR";
  const messages=Array.isArray(input.messages)?input.messages.filter((m):m is string=>typeof m==="string").map(m=>m.trim()).filter(Boolean):[];
  if(messages.length<2||messages.length>100||messages.some(m=>m.length>4000))return reply({error:"Add between 2 and 100 messages. Each message can contain up to 4,000 characters."},400);
  const bytes=crypto.getRandomValues(new Uint8Array(9));const slug=btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
  const {data,error}=await admin.from("king_codes_sequential_qrs").insert({user_id:user.id,slug,label:label||"Sequential QR",messages}).select("id,slug,label,messages,scan_count,created_at").single();
  if(error||!data)return reply({error:"Could not create sequential QR. Please try again."},500);
  return reply({...data,short_url:SITE_URL+"/q/"+slug});
 }
 if(input.action==="resolve-sequential"){
  const slug=typeof input.slug==="string"?input.slug:"";
  if(!/^[A-Za-z0-9_-]{8,24}$/.test(slug))return reply({error:"This sequential QR is invalid."},400);
  const {data,error}=await admin.rpc("king_codes_resolve_sequential_qr",{p_slug:slug});
  if(error||!data)return reply({error:"This sequential QR is temporarily unavailable."},503);
  if(!data.ok)return reply({error:"This sequential QR was not found or is disabled."},404);
  await admin.from("king_codes_analytics_events").insert({owner_id:data.user_id,event_type:"scan",metadata:{source:"sequential_qr",sequential_qr_id:data.id,scan_number:data.scan_number,device:deviceOf(req.headers.get("user-agent")||"")}});
  return reply({label:data.label,message:data.message,scan_number:Math.min(data.scan_number,data.total_messages),total_messages:data.total_messages});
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
  return reply({...data,short_url:SITE_URL+"/r/"+slug});
 }

 if(input.action==="update-dynamic"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to update this dynamic QR."},401);
  const id=typeof input.id==="string"?input.id:"",destination=typeof input.destination_url==="string"?input.destination_url.trim():"",label=typeof input.label==="string"?input.label.trim().slice(0,80):"";
  if(!/^[0-9a-f-]{36}$/i.test(id))return reply({error:"Invalid dynamic QR."},400);
  let parsed:URL;try{parsed=new URL(destination);}catch{return reply({error:"Enter a valid destination URL."},400);}
  if(!["http:","https:"].includes(parsed.protocol))return reply({error:"Only HTTP and HTTPS links are supported."},400);
  const {data,error}=await admin.from("king_codes_dynamic_links").update({destination_url:parsed.toString(),label:label||"Dynamic QR"}).eq("id",id).eq("user_id",user.id).select("id,slug,label,destination_url,max_scans,expires_at,scan_count,created_at").maybeSingle();
  if(error||!data)return reply({error:"Could not update this dynamic QR."},404);
  return reply({...data,short_url:SITE_URL+"/r/"+data.slug});
 }
 if(input.action==="resolve-dynamic"){
  const slug=typeof input.slug==="string"?input.slug:"";
  if(!/^[A-Za-z0-9_-]{8,24}$/.test(slug))return reply({error:"This dynamic QR link is invalid."},400);
  // Link-preview bots (WhatsApp, Telegram…) get the destination without being counted as scans.
  if(input.preview===true){
   const {data:link}=await admin.from("king_codes_dynamic_links").select("destination_url,expires_at,max_scans,scan_count").eq("slug",slug).maybeSingle();
   if(!link)return reply({error:"This dynamic QR link was not found."},404);
   if((link.expires_at&&new Date(link.expires_at).getTime()<=Date.now())||(link.max_scans!==null&&link.scan_count>=link.max_scans))return reply({error:"This dynamic QR link is no longer active."},410);
   return reply({redirect_url:link.destination_url,scan_count:link.scan_count});
  }
  const {data,error}=await admin.rpc("king_codes_resolve_dynamic_link",{p_slug:slug});
  if(error||!data)return reply({error:"This dynamic QR link is temporarily unavailable."},503);
  if(!data.ok){const messages:Record<string,string>={not_found:"This dynamic QR link was not found.",disabled:"This dynamic QR link has been disabled.",expired:"This dynamic QR link has expired.",limit_reached:"This dynamic QR link has reached its scan limit."};return reply({error:messages[data.reason]||"This dynamic QR link is unavailable."},data.reason==="not_found"?404:410);}
  const meta=(input.meta&&typeof input.meta==="object")?input.meta as Record<string,unknown>:{};
  await admin.from("king_codes_analytics_events").insert({owner_id:data.user_id,event_type:"scan",metadata:{source:"dynamic_qr",dynamic_link_id:data.id,scan_count:data.scan_count,device:clean(meta.device,40)||deviceOf(req.headers.get("user-agent")||""),country:clean(meta.country,4),region:clean(meta.region,60),city:clean(meta.city,60)}});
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
  await admin.from("king_codes_analytics_events").insert({owner_id:data.user_id,code_id:id,event_type:"unlock",metadata:{source:"protected_barcode",device:deviceOf(req.headers.get("user-agent")||"")}});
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
  await admin.from("king_codes_analytics_events").insert({owner_id:data.user_id,code_id:id,event_type:"unlock",metadata:{source:"protected_link",device:deviceOf(req.headers.get("user-agent")||"")}});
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
   const html=`<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:28px;color:#171717"><h2>New King Codes payment request</h2><p>A customer has submitted a payment request for your review.</p><p><b>Customer:</b> ${who}<br><b>Email:</b> ${user.email||"Not available"}<br><b>Plan:</b> ${plan.toUpperCase()} · ${period}<br><b>Amount:</b> ₦${amount.toLocaleString("en-NG")}<br><b>Payment reference:</b> ${safeRef}<br><b>Submitted:</b> ${date}</p><p><a href="${SITE_URL}/app/admin">Open King Codes Admin</a></p></div>`;
   const sent=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+resendKey,"Content-Type":"application/json"},body:JSON.stringify({from:EMAIL_FROM,to:[ADMIN_EMAIL],subject:"New King Codes payment request · "+plan.toUpperCase()+" · ₦"+amount.toLocaleString("en-NG"),html,text:"New payment request\nCustomer: "+who+" ("+(user.email||"email unavailable")+")\nPlan: "+plan+" "+period+"\nAmount: NGN "+amount+"\nReference: "+reference+"\nSubmitted: "+date+"\nReview in the King Codes Admin Control Centre."})});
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
 /* ---------- Link pages (Pro) ---------- */
 if(input.action==="create-page"||input.action==="update-page"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in to publish a page."},401);
  if(user.app_metadata?.role!=="admin"&&!await hasPlan(user.id,["pro","business"]))return reply({error:"Link pages are a Pro feature. Upgrade to continue."},403);
  const raw=(input.page&&typeof input.page==="object")?input.page as Record<string,unknown>:{};
  const theme=["royal","ivory","emerald"].includes(String(raw.theme))?String(raw.theme):"royal";
  const safeUrl=(u:unknown)=>{try{const p=new URL(String(u));return ["http:","https:"].includes(p.protocol)?p.toString():"";}catch{return "";}};
  const links=(Array.isArray(raw.links)?raw.links:[]).slice(0,12).map((l:Record<string,unknown>)=>({title:clean(l?.title,60),url:safeUrl(l?.url)})).filter(l=>l.title&&l.url);
  const menu=(Array.isArray(raw.menu)?raw.menu:[]).slice(0,60).map((m:Record<string,unknown>)=>({name:clean(m?.name,80),price:clean(m?.price,24)})).filter(m=>m.name);
  const page={title:clean(raw.title,60),bio:clean(raw.bio,240),theme,links,menu,whatsapp:clean(raw.whatsapp,20).replace(/[^\d+]/g,"")};
  if(!page.title)return reply({error:"Give your page a title."},400);
  const label=clean(input.label,80)||page.title;
  if(input.action==="create-page"){
   const {count}=await admin.from("king_codes_codes").select("id",{count:"exact",head:true}).eq("user_id",user.id).eq("code_type","page");
   if((count||0)>=50)return reply({error:"You've reached the limit of 50 pages. Delete one to add another."},400);
   const {data,error}=await admin.from("king_codes_codes").insert({user_id:user.id,label,code_type:"page",payload:JSON.stringify(page),content_kind:"page"}).select("id").single();
   if(error||!data)return reply({error:"Could not publish the page."},500);
   return reply({id:data.id},201);
  }
  const id=typeof input.id==="string"?input.id:"";
  if(!/^[0-9a-f-]{36}$/i.test(id))return reply({error:"Invalid page."},400);
  const {data,error}=await admin.from("king_codes_codes").update({label,payload:JSON.stringify(page),updated_at:new Date().toISOString()}).eq("id",id).eq("user_id",user.id).eq("code_type","page").select("id").maybeSingle();
  if(error||!data)return reply({error:"Could not update this page."},404);
  return reply({id:data.id});
 }
 if(input.action==="public-page"){
  const id=typeof input.id==="string"?input.id:"";
  if(!/^[0-9a-f-]{36}$/i.test(id))return reply({error:"This page link is invalid."},400);
  const {data}=await admin.from("king_codes_codes").select("id,user_id,label,payload").eq("id",id).eq("code_type","page").maybeSingle();
  if(!data)return reply({error:"This page doesn't exist or was removed."},404);
  if(!await hasPlan(data.user_id,["pro","business"])){
   const {data:owner}=await admin.auth.admin.getUserById(data.user_id);
   if(owner?.user?.app_metadata?.role!=="admin")return reply({error:"This page is paused by its owner."},410);
  }
  let page:unknown=null;try{page=JSON.parse(data.payload);}catch{page=null;}
  if(!page)return reply({error:"This page is unavailable."},500);
  await admin.from("king_codes_analytics_events").insert({owner_id:data.user_id,code_id:data.id,event_type:"scan",metadata:{source:"page",device:deviceOf(req.headers.get("user-agent")||"")}});
  return reply({label:data.label,page});
 }

 /* ---------- QR staff check-in (Business) ---------- */
 if(input.action==="checkin-info"){
  const orgId=typeof input.org_id==="string"?input.org_id:"";
  if(!/^[0-9a-f-]{36}$/i.test(orgId))return reply({error:"Invalid check-in code."},400);
  const {data}=await admin.from("king_codes_organisations").select("name").eq("id",orgId).maybeSingle();
  if(!data)return reply({error:"This check-in code isn't valid."},404);
  return reply({organisation:data.name});
 }
 if(input.action==="attendance-checkin"){
  const orgId=typeof input.org_id==="string"?input.org_id:"";
  const code=clean(input.employee_code,20).toUpperCase();
  const t=clean(input.t,20),s=clean(input.s,64),device=clean(input.device_id,64);
  if(!/^[0-9a-f-]{36}$/i.test(orgId)||!code||!t||!s)return reply({error:"Scan the check-in code at your workplace again."},400);
  const {data:org}=await admin.from("king_codes_organisations").select("id,owner_id,name,checkin_secret,work_start,late_grace_minutes,timezone,require_rotating").eq("id",orgId).maybeSingle();
  if(!org?.checkin_secret)return reply({error:"This check-in code isn't valid."},404);
  // Business plan (or administrator) required for the owner.
  if(!await hasPlan(org.owner_id,["business"])){
   const {data:owner}=await admin.auth.admin.getUserById(org.owner_id);
   if(owner?.user?.app_metadata?.role!=="admin")return reply({error:"Check-in is paused for this workplace. Ask your manager."},403);
  }
  // Verify the signed code: rotating windows of 30 s (accept up to 2 minutes old), or the static code when allowed.
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey("raw",enc.encode(org.checkin_secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sign=async(w:string)=>[...new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(`${org.id}.${w}`)))].map(b=>b.toString(16).padStart(2,"0")).join("").slice(0,24);
  let valid=false;
  if(t==="static"){valid=!org.require_rotating&&await sign("static")===s;}
  else if(/^\d{1,12}$/.test(t)){const w=Number(t),now=Math.floor(Date.now()/30000);if(w<=now+1&&w>=now-4)valid=await sign(t)===s;}
  if(!valid)return reply({error:t==="static"?"This printed code has been switched off. Scan the screen at the door.":"This code has expired. Scan the door screen again."},403);
  // Brute-force protection on staff IDs reuses the PIN attempt limiter (per workplace + IP).
  const ipKey=await clientIpHash(req);if(!ipKey)return reply({error:"Check-in is temporarily unavailable. Try again."},503);
  const {data:emp}=await admin.from("king_codes_employees").select("id,full_name,active").eq("organisation_id",org.id).ilike("employee_code",code.replace(/[%_\\]/g,"\\$&")).maybeSingle();
  const found=!!emp?.active;
  const {data:allowed,error:limitError}=await admin.rpc("king_codes_record_pin_attempt",{p_code_id:org.id,p_ip_hash:ipKey,p_succeeded:found});
  if(limitError||typeof allowed!=="boolean")return reply({error:"Check-in is temporarily unavailable."},503);
  if(!allowed)return reply({error:"Too many wrong staff IDs. Wait 15 minutes, then try again."},429);
  if(!found||!emp)return reply({error:"That staff ID isn't on the list. Check it with your manager."},404);
  // Local day and time in the workplace's time zone.
  const tz=org.timezone||"Africa/Lagos";const now=new Date();
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false}).formatToParts(now).map(p=>[p.type,p.value]));
  const day=`${parts.year}-${parts.month}-${parts.day}`;
  const minutes=Number(parts.hour)%24*60+Number(parts.minute);
  const [sh,sm]=String(org.work_start||"09:00").split(":").map(Number);
  const late=minutes>(sh*60+sm+Number(org.late_grace_minutes??15));
  const timeLabel=`${String(parts.hour).padStart(2,"0")}:${parts.minute}`;
  const deviceHash=device?(await derive(device,"king-codes-device-v1")).slice(0,32):null;
  const {data:existing}=await admin.from("king_codes_attendance").select("id,check_in,check_out").eq("employee_id",emp.id).eq("attendance_day",day).maybeSingle();
  if(!existing){
   const {error}=await admin.from("king_codes_attendance").insert({organisation_id:org.id,employee_id:emp.id,attendance_day:day,check_in:now.toISOString(),method:"qr",is_late:late,device_hash:deviceHash});
   if(error)return reply({error:"Could not record your check-in. Try again."},500);
   return reply({name:emp.full_name,action:"in",time:timeLabel,late,organisation:org.name});
  }
  if(existing.check_out)return reply({name:emp.full_name,action:"done",time:timeLabel,late:false,organisation:org.name});
  if(now.getTime()-new Date(existing.check_in).getTime()<5*60000)return reply({error:"You checked in a moment ago. Scan again when you leave."},409);
  const {error}=await admin.from("king_codes_attendance").update({check_out:now.toISOString()}).eq("id",existing.id);
  if(error)return reply({error:"Could not record your check-out. Try again."},500);
  return reply({name:emp.full_name,action:"out",time:timeLabel,late:false,organisation:org.name});
 }
 if(input.action==="rotate-checkin-secret"){
  const user=await userFrom(req);if(!user)return reply({error:"Sign in first."},401);
  const orgId=typeof input.org_id==="string"?input.org_id:"";
  if(!/^[0-9a-f-]{36}$/i.test(orgId))return reply({error:"Invalid business."},400);
  const secret=[...crypto.getRandomValues(new Uint8Array(24))].map(b=>b.toString(16).padStart(2,"0")).join("");
  const {data,error}=await admin.from("king_codes_organisations").update({checkin_secret:secret}).eq("id",orgId).eq("owner_id",user.id).select("id").maybeSingle();
  if(error||!data)return reply({error:"Could not reset the check-in key."},404);
  return reply({ok:true});
 }
 return reply({error:"Unknown action."},400);
});