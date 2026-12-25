/**
 * Guest page languages for King Codes Dine: English, Hausa and Nigerian Pidgin.
 * Keys are the English text, so English needs no entry and a missing translation falls back to English.
 * Hausa uses the common masculine "you" (ka) used on public signs. {name} marks a value filled in at runtime.
 */
import { createContext, useContext } from "react";

export type Lang = "en" | "ha" | "pcm";
export const LANG_NAMES: Record<Lang, string> = { en: "English", ha: "Hausa", pcm: "Pidgin" };

type Entry = { ha: string; pcm: string };
const T: Record<string, Entry> = {
  // Order status
  "Sent. Waiting for the staff to confirm": { ha: "An aika. Ana jiran ma'aikata su tabbatar", pcm: "We don send am. Dey wait make staff confirm" },
  Confirmed: { ha: "An tabbatar", pcm: "Dem don confirm" },
  "Being prepared": { ha: "Ana shiryawa", pcm: "Dem dey prepare am" },
  Served: { ha: "An kawo", pcm: "Dem don serve" },
  "Not accepted. Please ask a waiter": { ha: "Ba a karɓa ba. Don Allah ka tambayi mai hidima", pcm: "Dem no accept am. Abeg ask waiter" },
  Sent: { ha: "An aika", pcm: "Sent" },
  Preparing: { ha: "Ana shiryawa", pcm: "Dey prepare" },

  // Page
  "This table code isn't working.": { ha: "Lambar teburin nan ba ta aiki.", pcm: "Dis table code no dey work." },
  "Table code not working": { ha: "Lambar tebur ba ta aiki", pcm: "Table code no dey work" },
  "Please ask a member of staff for help.": { ha: "Don Allah ka nemi taimakon ma'aikaci.", pcm: "Abeg ask one staff make dem help you." },
  "Loading menu": { ha: "Ana loda jerin abinci", pcm: "Menu dey load" },
  "Ordering from the table is paused right now. A waiter will take your order.": {
    ha: "An dakatar da yin oda daga tebur yanzu. Mai hidima zai karɓi odarka.",
    pcm: "Ordering from table don pause for now. Waiter go take your order.",
  },
  Menu: { ha: "Jerin abinci", pcm: "Menu" },
  "Your table": { ha: "Teburinka", pcm: "Your table" },
  "{n} orders in progress": { ha: "Oda {n} suna kan hanya", pcm: "{n} order dey go on" },
  All: { ha: "Duka", pcm: "All" },
  "The menu is being updated. Please ask a waiter.": { ha: "Ana sabunta jerin abinci. Don Allah ka tambayi mai hidima.", pcm: "Dem dey update di menu. Abeg ask waiter." },
  "Only {n} left": { ha: "Saura {n} kawai", pcm: "Na only {n} remain" },
  "Sold out": { ha: "Ya ƙare", pcm: "E don finish" },
  Add: { ha: "Ƙara", pcm: "Add" },
  "Add {name}": { ha: "Ƙara {name}", pcm: "Add {name}" },
  "One less {name}": { ha: "Rage {name} ɗaya", pcm: "Remove one {name}" },
  "One more {name}": { ha: "Ƙara {name} ɗaya", pcm: "Add one more {name}" },
  "One less": { ha: "Rage ɗaya", pcm: "Remove one" },
  "One more": { ha: "Ƙara ɗaya", pcm: "Add one" },
  Pay: { ha: "Biya", pcm: "Pay" },
  "View order · {n} items": { ha: "Duba oda · abu {n}", pcm: "See order · {n} items" },
  "View order · 1 item": { ha: "Duba oda · abu 1", pcm: "See order · 1 item" },
  "Order sent to the staff": { ha: "An aika odarka ga ma'aikata", pcm: "We don send your order give staff" },
  "A waiter is on the way": { ha: "Mai hidima yana zuwa", pcm: "Waiter dey come" },
  "Couldn't reach the staff. Please wave to a waiter.": { ha: "Ba a samu ma'aikata ba. Don Allah ka daga hannu ga mai hidima.", pcm: "We no fit reach staff. Abeg wave give waiter." },
  "Waiter is coming": { ha: "Mai hidima yana zuwa", pcm: "Waiter dey come" },
  "Call a waiter": { ha: "Kira mai hidima", pcm: "Call waiter" },
  Language: { ha: "Harshe", pcm: "Language" },

  // Cart
  "Your order didn't go through. Please try again.": { ha: "Odarka ba ta tafi ba. Don Allah ka sake gwadawa.", pcm: "Your order no go. Abeg try again." },
  "Your order": { ha: "Odarka", pcm: "Your order" },
  "Note, e.g. no ice": { ha: "Bayani, misali babu ƙanƙara", pcm: "Note, like “no ice”" },
  "Anything else for the staff?": { ha: "Akwai wani abu da kake so ma'aikata su sani?", pcm: "Anything else wey staff suppose know?" },
  "(optional)": { ha: "(ba dole ba)", pcm: "(if you like)" },
  "Your first name": { ha: "Sunanka na farko", pcm: "Your first name" },
  "Phone number": { ha: "Lambar waya", pcm: "Phone number" },
  "Sending…": { ha: "Ana aikawa…", pcm: "E dey send…" },
  "Send order · {amount}": { ha: "Aika oda · {amount}", pcm: "Send order · {amount}" },
  "You pay at the end. Your order goes straight to the staff.": {
    ha: "Za ka biya a ƙarshe. Odarka za ta tafi kai tsaye ga ma'aikata.",
    pcm: "You go pay for di end. Your order go reach staff straight.",
  },
  "Weak network. Your order will be sent when the connection comes back, so you can keep this page open.": {
    ha: "Intanet ba ta da ƙarfi. Za a aika odarka idan intanet ta dawo, don haka ka bar shafin nan a buɗe.",
    pcm: "Network weak. Your order go send when network come back, so leave dis page open.",
  },

  // Your table
  "No orders yet": { ha: "Babu oda tukuna", pcm: "No order yet" },
  "Ask a waiter to open your table, then order from the menu.": {
    ha: "Ka ce wa mai hidima ya buɗe teburinka, sannan ka yi oda daga jerin abinci.",
    pcm: "Tell waiter make e open your table, then order from di menu.",
  },
  "Choose from the menu and send your order. It will show here.": {
    ha: "Zaɓi daga jerin abinci ka aika odarka. Za ta bayyana a nan.",
    pcm: "Choose from di menu, send your order. E go show here.",
  },
  "See the menu": { ha: "Duba jerin abinci", pcm: "See di menu" },
  "Order {n}": { ha: "Oda ta {n}", pcm: "Order {n}" },
  Finished: { ha: "Ya ƙare", pcm: "E don finish" },
  "Sorry, {items} just ran out. We've taken it off your bill. You can choose something else from the menu.": {
    ha: "Yi haƙuri, {items} ya ƙare yanzu. An cire shi daga lissafinka. Za ka iya zaɓar wani abu daga jerin abinci.",
    pcm: "Sorry, {items} don finish. We don remove am from your bill. You fit choose another thing from di menu.",
  },
  and: { ha: "da", pcm: "and" },
  "Bill so far": { ha: "Lissafi zuwa yanzu", pcm: "Your bill so far" },
  "Paid. Thank you!": { ha: "An biya. Mun gode!", pcm: "You don pay. Thank you!" },
  "Receipt sent. The staff are checking your transfer.": { ha: "An aika rasit. Ma'aikata suna duba kuɗin da ka tura.", pcm: "We don send di receipt. Staff dey check your transfer." },
  "A waiter is on the way for payment.": { ha: "Mai hidima yana zuwa karɓar kuɗi.", pcm: "Waiter dey come collect payment." },
  "The whole bill is being paid. The staff will confirm.": { ha: "Ana biyan duk lissafin. Ma'aikata za su tabbatar.", pcm: "Dem dey pay di whole bill. Staff go confirm." },
  "Still to pay": { ha: "Saura a biya", pcm: "Wetin remain to pay" },
  "Pay your part": { ha: "Biya kasonka", pcm: "Pay your own part" },
  "Ready to pay": { ha: "Na shirya biya", pcm: "I wan pay now" },
  "Sharing the bill? You can split it on the next screen.": { ha: "Za ku raba lissafi? Kuna iya rabawa a shafi na gaba.", pcm: "Una wan share di bill? You fit split am for next screen." },
  "We've reminded the staff about your order.": { ha: "Mun tunatar da ma'aikata game da odarka.", pcm: "We don remind staff about your order." },
  "We've reminded the staff about your order": { ha: "Mun tunatar da ma'aikata game da odarka", pcm: "We don remind staff about your order" },
  "Taking longer than usual?": { ha: "Ya fi yadda aka saba daɗewa?", pcm: "E dey take long pass normal?" },
  "Remind the staff": { ha: "Tunatar da ma'aikata", pcm: "Remind staff" },
  "Please wave to a waiter.": { ha: "Don Allah ka daga hannu ga mai hidima.", pcm: "Abeg wave give waiter." },

  // Paying
  "How much are you paying?": { ha: "Nawa za ka biya?", pcm: "How much you wan pay?" },
  "How will you pay {amount}?": { ha: "Ta yaya za ka biya {amount}?", pcm: "How you wan pay {amount}?" },
  "Pay by transfer": { ha: "Biya ta tura kuɗi", pcm: "Pay with transfer" },
  Bill: { ha: "Lissafi", pcm: "Bill" },
  Paid: { ha: "An biya", pcm: "Paid" },
  "Being paid": { ha: "Ana biya", pcm: "Dem dey pay" },
  Left: { ha: "Saura", pcm: "Remain" },
  "Everything that's left": { ha: "Duk abin da ya rage", pcm: "Everything wey remain" },
  "The whole bill": { ha: "Duk lissafin", pcm: "Di whole bill" },
  "Split equally": { ha: "Raba daidai", pcm: "Share am equal" },
  "Everyone pays the same": { ha: "Kowa zai biya daidai", pcm: "Everybody pay di same" },
  "Number of people": { ha: "Yawan mutane", pcm: "How many people" },
  "Fewer people": { ha: "Rage mutane", pcm: "Less people" },
  "More people": { ha: "Ƙara mutane", pcm: "More people" },
  "Each person pays {amount}": { ha: "Kowane mutum zai biya {amount}", pcm: "Each person go pay {amount}" },
  "(only {amount} is left)": { ha: "(saura {amount} kawai)", pcm: "(na only {amount} remain)" },
  "Only what I had": { ha: "Abin da na ci kawai", pcm: "Only wetin I chop" },
  "Choose your items": { ha: "Zaɓi abubuwanka", pcm: "Choose your own" },
  "Every item is already being paid for.": { ha: "Ana biyan duk abubuwan.", pcm: "Dem don dey pay for everything." },
  "{n} left to pay": { ha: "{n} saura a biya", pcm: "{n} remain to pay" },
  "A different amount": { ha: "Wani adadi daban", pcm: "Another amount" },
  "Type how much": { ha: "Rubuta nawa", pcm: "Type how much" },
  "Amount you are paying": { ha: "Adadin da za ka biya", pcm: "Amount wey you dey pay" },
  "Your name (optional)": { ha: "Sunanka (ba dole ba)", pcm: "Your name (if you like)" },
  "So the staff know whose payment it is": { ha: "Don ma'aikata su san na wane ne kuɗin", pcm: "So staff go know whose payment" },
  "Pay {amount}": { ha: "Biya {amount}", pcm: "Pay {amount}" },
  "Card (POS)": { ha: "Kati (POS)", pcm: "Card (POS)" },
  "A waiter brings the POS machine to you": { ha: "Mai hidima zai kawo maka injin POS", pcm: "Waiter go bring POS come meet you" },
  "Bank transfer": { ha: "Tura kuɗi ta banki", pcm: "Bank transfer" },
  "Copy the account, pay in your bank app, upload the receipt": {
    ha: "Kwafi lambar asusu, ka biya a manhajar bankinka, ka ɗora rasit",
    pcm: "Copy di account, pay for your bank app, upload di receipt",
  },
  Cash: { ha: "Tsabar kuɗi", pcm: "Cash" },
  "A waiter comes to collect it": { ha: "Mai hidima zai zo ya karɓa", pcm: "Waiter go come collect am" },
  Bank: { ha: "Banki", pcm: "Bank" },
  "Account name": { ha: "Sunan asusu", pcm: "Account name" },
  "Account number": { ha: "Lambar asusu", pcm: "Account number" },
  Copied: { ha: "An kwafa", pcm: "Copied" },
  "Copy account number": { ha: "Kwafi lambar asusu", pcm: "Copy account number" },
  "Open your bank app and send {amount}.": { ha: "Buɗe manhajar bankinka ka tura {amount}.", pcm: "Open your bank app, send {amount}." },
  "Take a screenshot or download the receipt.": { ha: "Ɗauki hoton allo ko ka sauke rasit.", pcm: "Screenshot am or download di receipt." },
  "Upload it here. The staff will check it and confirm.": { ha: "Ɗora shi a nan. Ma'aikata za su duba su tabbatar.", pcm: "Upload am here. Staff go check am, confirm." },
  "Uploading…": { ha: "Ana ɗorawa…", pcm: "E dey upload…" },
  "Upload receipt": { ha: "Ɗora rasit", pcm: "Upload receipt" },
  "A waiter is bringing the POS machine": { ha: "Mai hidima yana kawo injin POS", pcm: "Waiter dey bring POS" },
  "A waiter is coming for your payment": { ha: "Mai hidima yana zuwa karɓar kuɗinka", pcm: "Waiter dey come collect your money" },
  "Receipt sent. The staff will confirm it.": { ha: "An aika rasit. Ma'aikata za su tabbatar.", pcm: "Receipt don go. Staff go confirm am." },
  "That didn't go through. Please try again or wave to a waiter.": {
    ha: "Hakan bai yi nasara ba. Ka sake gwadawa ko ka daga hannu ga mai hidima.",
    pcm: "E no work. Try again or wave give waiter.",
  },
  "The receipt didn't upload. Please try again.": { ha: "Rasit bai ɗoru ba. Don Allah ka sake gwadawa.", pcm: "Receipt no upload. Abeg try again." },
  "Waiting for the waiter": { ha: "Ana jiran mai hidima", pcm: "Dey wait for waiter" },
  "Checking the transfer": { ha: "Ana duba kuɗin da aka tura", pcm: "Dem dey check di transfer" },
  Card: { ha: "Kati", pcm: "Card" },
  Transfer: { ha: "Tura kuɗi", pcm: "Transfer" },
  You: { ha: "Kai", pcm: "You" },
  Someone: { ha: "Wani", pcm: "Somebody" },
  Cancel: { ha: "Soke", pcm: "Cancel" },

  // Rating, sheets
  "How was the service?": { ha: "Yaya hidimar ta kasance?", pcm: "How di service be?" },
  Rating: { ha: "Ƙima", pcm: "Rating" },
  "Tell us more (optional)": { ha: "Ƙara gaya mana (ba dole ba)", pcm: "Tell us more (if you like)" },
  Send: { ha: "Aika", pcm: "Send" },
  "Thank you for your feedback": { ha: "Mun gode da ra'ayinka", pcm: "Thank you for your feedback" },
  "Couldn't send your rating": { ha: "Ba a iya aika ra'ayinka ba", pcm: "We no fit send your rating" },
  Back: { ha: "Koma baya", pcm: "Back" },
  Close: { ha: "Rufe", pcm: "Close" },

  // Weak network
  "No internet. You're seeing the menu from your last visit.": { ha: "Babu intanet. Kana ganin jerin abinci na ziyararka ta ƙarshe.", pcm: "Network no dey. Na di menu from your last visit you dey see." },
  "Photos are off to save data.": { ha: "An kashe hotuna don rage kashe data.", pcm: "We off pictures to save data." },
  "Show photos": { ha: "Nuna hotuna", pcm: "Show pictures" },
  "Hide photos": { ha: "Ɓoye hotuna", pcm: "Hide pictures" },

  // Messages from the server
  "This table code is not active.": { ha: "Lambar teburin nan ba ta aiki.", pcm: "Dis table code no dey work." },
  "This venue is not taking orders right now. Please ask a waiter.": { ha: "Wurin nan ba ya karɓar oda yanzu. Don Allah ka tambayi mai hidima.", pcm: "Dis place no dey take order now. Abeg ask waiter." },
  "Your order is empty.": { ha: "Babu komai a odarka.", pcm: "Your order empty." },
  "Too many orders from this table just now. Please wait a moment or ask a waiter.": {
    ha: "Oda sun yi yawa daga teburin nan yanzu. Don Allah ka jira kaɗan ko ka tambayi mai hidima.",
    pcm: "Too many order from dis table now. Abeg wait small or ask waiter.",
  },
  "Please ask a waiter to open your table first.": { ha: "Don Allah ka ce wa mai hidima ya buɗe teburinka tukuna.", pcm: "Abeg tell waiter make e open your table first." },
  "Something in your order is no longer on the menu.": { ha: "Wani abu a odarka ba ya cikin jerin abinci yanzu.", pcm: "One thing for your order no dey menu again." },
  "This bill is already fully paid or being paid.": { ha: "An riga an biya ko ana biyan duk lissafin.", pcm: "Dem don pay or dey pay di whole bill." },
  "Please upload a picture of your transfer receipt.": { ha: "Don Allah ka ɗora hoton rasit ɗin tura kuɗi.", pcm: "Abeg upload picture of your transfer receipt." },
  "Please choose a smaller picture of your receipt.": { ha: "Don Allah ka zaɓi ƙaramin hoton rasit.", pcm: "Abeg choose smaller picture of di receipt." },
  "There is no open bill on this table.": { ha: "Babu lissafi a buɗe a teburin nan.", pcm: "No open bill for dis table." },
  "Please wait a moment. The staff have your request.": { ha: "Don Allah ka jira kaɗan. Ma'aikata sun samu buƙatarka.", pcm: "Abeg wait small. Staff don get your request." },
  "Choose the items you had.": { ha: "Zaɓi abubuwan da ka ci.", pcm: "Choose wetin you chop." },
  "Enter an amount.": { ha: "Rubuta adadi.", pcm: "Put amount." },
  "One of those items is no longer on the bill. Please choose again.": {
    ha: "Ɗaya daga cikin abubuwan ba ya cikin lissafi yanzu. Don Allah ka sake zaɓa.",
    pcm: "One of dem no dey di bill again. Abeg choose again.",
  },
  "There are already many payments waiting. Please ask a waiter.": {
    ha: "Akwai biyan kuɗi da yawa da ake jira. Don Allah ka tambayi mai hidima.",
    pcm: "Plenty payment dey wait already. Abeg ask waiter.",
  },
  // Rewards
  "Rewards: {n} points used": { ha: "Lada: an yi amfani da maki {n}", pcm: "Rewards: {n} points don use" },
  Discount: { ha: "Rangwame", pcm: "Discount" },
  "You earned {n} points on this visit. You now have {total}.": { ha: "Ka samu maki {n} a wannan ziyara. Yanzu kana da {total}.", pcm: "You don get {n} points for dis visit. Now you get {total}." },
  "Happy birthday, {name}!": { ha: "Barka da zagayowar ranar haihuwa, {name}!", pcm: "Happy birthday, {name}!" },
  "Happy birthday!": { ha: "Barka da zagayowar ranar haihuwa!", pcm: "Happy birthday!" },
  "Your treat: {treat}. Show this to your waiter.": { ha: "Kyautarka: {treat}. Nuna wa mai hidima wannan.", pcm: "Your treat: {treat}. Show waiter dis one." },
  "until {time}": { ha: "har {time}", pcm: "till {time}" },
  Members: { ha: "Membobi", pcm: "Members" },
  "Welcome back, {name}!": { ha: "Barka da dawowa, {name}!", pcm: "Welcome back, {name}!" },
  "Welcome back!": { ha: "Barka da dawowa!", pcm: "Welcome back!" },
  "Hi {name}, you're a member": { ha: "Sannu {name}, kai memba ne", pcm: "Hi {name}, you be member" },
  "You're a member": { ha: "Kai memba ne", pcm: "You be member" },
  "{points} points": { ha: "Maki {points}", pcm: "{points} points" },
  "visit {n}": { ha: "ziyara ta {n}", pcm: "visit {n}" },
  "Join rewards: {pct}% back on every visit": { ha: "Shiga lada: ka samu {pct}% a duk ziyara", pcm: "Join rewards: collect {pct}% back every time you come" },
  "Free. No app or password. Your card stays on this phone.": { ha: "Kyauta ne. Babu manhaja ko kalmar sirri. Katinka zai zauna a wayar nan.", pcm: "E free. No app, no password. Your card go dey dis phone." },
  "You're in!": { ha: "An shigar da kai!", pcm: "You don join!" },
  "You'll earn points every time you pay here. Use them on any bill once you have {n}.": {
    ha: "Za ka riƙa samun maki duk lokacin da ka biya a nan. Za ka iya amfani da su a kowane lissafi idan ka kai {n}.",
    pcm: "You go dey get points anytime you pay here. Once you reach {n}, you fit use dem for any bill.",
  },
  "Your card is saved on this phone. Send it to yourself so you don't lose it if you change phones.": {
    ha: "An ajiye katinka a wayar nan. Ka tura wa kanka don kada ya ɓace idan ka canja waya.",
    pcm: "Your card dey save for dis phone. Send am give yourself so e no go loss if you change phone.",
  },
  "Send my card to my WhatsApp": { ha: "Tura katina zuwa WhatsApp ɗina", pcm: "Send my card go my WhatsApp" },
  Done: { ha: "Shi ke nan", pcm: "Done" },
  "Join {venue} rewards": { ha: "Shiga ladan {venue}", pcm: "Join {venue} rewards" },
  "Every {spend} you spend earns 1 point. Each point is worth {value} off a future bill.": {
    ha: "Duk {spend} da ka kashe yana ba ka maki 1. Kowane maki yana rage {value} a lissafi na gaba.",
    pcm: "Every {spend} you spend na 1 point. Each point go remove {value} from your next bill.",
  },
  "Send me offers from {venue} on WhatsApp or SMS": { ha: "Turo mini tayi daga {venue} ta WhatsApp ko SMS", pcm: "Send me offers from {venue} for WhatsApp or SMS" },
  "Birthday, for a treat": { ha: "Ranar haihuwa, don kyauta", pcm: "Birthday, for treat" },
  Month: { ha: "Wata", pcm: "Month" },
  Day: { ha: "Rana", pcm: "Day" },
  "Join for free": { ha: "Shiga kyauta", pcm: "Join free" },
  "No app or password. We never show your number to other guests.": { ha: "Babu manhaja ko kalmar sirri. Ba ma nuna lambarka ga sauran baƙi.", pcm: "No app, no password. We no dey show your number to other people." },
  "Join rewards and earn points on this bill": { ha: "Shiga lada ka samu maki a wannan lissafin", pcm: "Join rewards, collect points for dis bill" },
  "Another guest's rewards card is on this bill.": { ha: "Katin lada na wani baƙo yana kan wannan lissafin.", pcm: "Another person rewards card don dey dis bill." },
  "{points} points. You can use them from {n}.": { ha: "Maki {points}. Za ka iya amfani da su daga {n}.", pcm: "{points} points. You fit use dem from {n}." },
  "{amount} taken off your bill": { ha: "An rage {amount} daga lissafinka", pcm: "We don remove {amount} from your bill" },
  "Use {n} points": { ha: "Yi amfani da maki {n}", pcm: "Use {n} points" },
  "Rewards are not on at this venue.": { ha: "Ba a kunna lada a wurin nan ba.", pcm: "Rewards no dey on for dis place." },
  "Your rewards card was not found on this phone.": { ha: "Ba a sami katin ladanka a wayar nan ba.", pcm: "We no see your rewards card for dis phone." },
  "Someone else's rewards card is already on this bill.": { ha: "Katin lada na wani yana kan wannan lissafin riga.", pcm: "Another person card don dey dis bill already." },
  "There is nothing left on the bill to use points on.": { ha: "Babu abin da ya rage a lissafi da za a yi amfani da maki.", pcm: "Nothing remain for di bill to use points." },
  "Check the phone number.": { ha: "Duba lambar wayar.", pcm: "Check di phone number." },
  "Check your birthday.": { ha: "Duba ranar haihuwarka.", pcm: "Check your birthday." },
  "Please try again later.": { ha: "Don Allah ka sake gwadawa nan gaba.", pcm: "Abeg try again later." },
};

// Server messages that carry an item name or number.
const PATTERNS: { re: RegExp; ha: string; pcm: string }[] = [
  { re: /^(.+) is sold out\. Please remove it from your order\.$/, ha: "{1} ya ƙare. Don Allah ka cire shi daga odarka.", pcm: "{1} don finish. Abeg comot am from your order." },
  { re: /^(.+) has just sold out\. Please remove it from your order\.$/, ha: "{1} ya ƙare yanzu. Don Allah ka cire shi daga odarka.", pcm: "{1} just finish. Abeg comot am from your order." },
  { re: /^Only (\d+) (.+) left\. Please reduce it in your order\.$/, ha: "Saura {1} {2} kawai. Don Allah ka rage a odarka.", pcm: "Na only {1} {2} remain. Abeg reduce am for your order." },
  { re: /^You need at least (\d+) points to use them\.$/, ha: "Kana buƙatar maki {1} aƙalla kafin ka yi amfani da su.", pcm: "You need at least {1} points before you fit use dem." },
  { re: /^(.+) is already being paid by someone else\. Please choose again\.$/, ha: "Wani yana biyan {1} riga. Don Allah ka sake zaɓa.", pcm: "Somebody don dey pay for {1}. Abeg choose again." },
];

export function translate(lang: Lang, en: string, vars?: Record<string, string | number>): string {
  let out = lang === "en" ? en : (T[en]?.[lang] ?? en);
  if (lang !== "en" && !T[en]) {
    for (const p of PATTERNS) {
      const m = en.match(p.re);
      if (m) {
        out = p[lang].replace(/\{(\d)\}/g, (_, i: string) => m[Number(i)] ?? "");
        break;
      }
    }
  }
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

export const LangContext = createContext<Lang>("en");
/** t("English text", { name: "Chapman" }) in the current guest language. */
export function useT() {
  const lang = useContext(LangContext);
  return (en: string, vars?: Record<string, string | number>) => translate(lang, en, vars);
}

/** First visit: Hausa phones get Hausa; otherwise English. The guest can switch at any time. */
export function startLang(offered: Lang[]): Lang {
  try {
    const saved = localStorage.getItem("kc-dine-lang") as Lang | null;
    if (saved && offered.includes(saved)) return saved;
  } catch {
    /* private mode */
  }
  const nav = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "en";
  if (nav.startsWith("ha") && offered.includes("ha")) return "ha";
  if (nav.startsWith("pcm") && offered.includes("pcm")) return "pcm";
  return offered.includes("en") ? "en" : offered[0]!;
}
