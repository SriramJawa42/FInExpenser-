// Local app knowledge and read-only data queries. Return only data from the signed-in user's store.
import { balances as accountBalances } from "../accounts.js";
import { balances as groupBalances, totalSpend, me } from "../splitMath.js";
import { today, addDays, nextDue, sumOf } from "../utils.js";
import { buildStats, quick } from "./local.js";
const pages = [
 ["dashboard","Dashboard","dashboard|home|overview","See your balance, spending, recent transactions and AI insights."],
 ["records","Records","records?|transactions?|expense history","Search, filter, edit and export income and expenses."],
 ["insights","Insights","insights|analytics|reports?|charts?","Compare spending by category, month and payment method."],
 ["budgets","Budgets","budgets?|savings target","Set your monthly and category limits and savings target."],
 ["accounts","Accounts","accounts?|wallets?|bank accounts?","Track balances, opening balances and account transfers."],
 ["scheduled","Scheduled","scheduled|schedules?|recurring|repeat(?:ing)? bills|subscriptions","Set recurring amounts, dates and frequencies."],
 ["scan","Scan Receipts","scan(?: receipts?)?|receipts?|ocr","Take or upload a receipt, read its fields, review and save. Optional AI reading requires the configured server."],
 ["tasks","Tasks","tasks?|to-do|reminders?|grocery list","Create lists, add tasks and due dates, and mark tasks complete."],
 ["split","Split Bills & Groups","split(?: bills)?(?: groups?)?|groups?|settle(?:ment)?s?","Create a group, enable live sync in Group info, invite each member, log shared expenses and settle balances."],
 ["tax","Income Tax & GST","tax|income tax|gst","Compare the app's labelled tax-year estimates and calculate inclusive or exclusive GST."],
 ["sip","SIP & Mutual Funds","sip|mutual funds?|investments?","Project SIP, lumpsum and annual step-up scenarios with an assumed rate."],
 ["loan","Loan & EMI","loan|emi|mortgage","Calculate EMI, amortization and extra monthly payments."],
 ["savings","Savings, FD & RD","savings|fd|rd|deposits?","Calculate deposit maturity and interest using an assumed rate."],
 ["hub","Financial Hub","financial hub|hub|resources?|guides","Browse finance tools and educational resources."],
 ["settings","Settings","settings|preferences|backup|restore|privacy|security","Manage profile, currency, local backup and restore, privacy, reminders and integrations."],
 ["help","Help","help|faq|support","Read the in-app guide and troubleshooting answers."]
];
export function appGuide(q) {
 const t=q.toLowerCase().trim().replace(/[?.!]$/,"");
 const m=t.match(/^(?:please\s+)?(?:open|go to|navigate to|show(?: me)? the|take me to)\s+(.+?)(?:\s+page|\s+screen|\s+calculator)?$/);
 const guide=/\b(?:where (?:is|are|can)|how to use|how do i (?:use|open|find)|what does|guide|help with|in (?:the )?(?:app|spendsense))\b/.test(t);
 if (/^(?:what can you do|help|features|capabilities|how to use spendsense)$/.test(t)) return {text:"I can calculate math and finance estimates, analyze your records, groups, accounts, budgets, schedules and tasks, draft income or expenses, and open any app screen. Try “coffee 120”, “my group balances”, “sqrt(144)” or “open loan calculator”."};
 if(/\b(?:how|where)\b.*\b(?:live sync|invite friends?|join (?:a )?group|shared group)\b/.test(t)) return {text:"Open Split → Group info → Enable live sync. Connect to the deployed shared server, generate a private code for each member, and ask them to join in SpendSense. Changes refresh automatically while the app is open.",page:"split"};
 if(/\b(?:how|where)\b.*\b(?:scan|read)\b.*\b(?:receipt|bill|invoice)\b/.test(t))return {text:"Open Scan Receipts, take a photo or choose a receipt, select on-device or configured AI reading, review the fields, then save the transaction.",page:"scan"};
 if(/\b(?:how|where)\b.*\b(?:export|backup|restore)\b/.test(t))return {text:"Open Settings → Backup & Restore to export or import a local JSON backup. Use Records for transaction exports and Split → Settle up for group CSV exports. Keep backups private.",page:"settings"};
 if(/\b(?:how|where)\b.*\b(?:add|log|record|edit|delete)\b.*\b(?:expense|income|transaction|record)s?\b/.test(t))return {text:"Use Add to enter an amount, category, account, date and note, then save. In Records, select an existing entry to edit or delete it. You can also say “add coffee 120” here to draft an expense.",page:"records"};
 const hit=m?pages.find(p=>new RegExp("^(?:"+p[2]+")$").test(m[1])):guide?pages.find(p=>new RegExp("\\b(?:"+p[2]+")\\b").test(t)):null;
 return hit?{text:m?`Open ${hit[1]}. ${hit[3]}`:hit[3],page:hit[0]}:null;
}
const list = (heading,rows,empty="Nothing recorded yet.") => rows.length ? [heading,...rows.map(s=>"• "+s)].join("\n") : empty;
const named = (q, values, key="name") => values.filter(v=>String(v[key]||"").trim()&&q.toLowerCase().includes(String(v[key]).toLowerCase()));
export function appData(question,data,user,fmt){
 const t=question.toLowerCase(),now=today(), month=now.slice(0,7);
 const stats=buildStats(data);
 const exp=data.tx.filter(x=>x.type==="expense"&&x.date.startsWith(month));
 const intent=/\b(my|our|today|this|list|show|remaining|left|balance|due|pending|how much|how many|total|status|progress|breakdown|summary|who owes|owed|owe)\b/;
 if(/\b(daily average spending|end of month prediction|overspending alert level|saving target suggestion)\b/.test(t)){
   return quick(t.includes("daily")?"daily":t.includes("prediction")?"predict":t.includes("overspending")?"alert":"saving",stats,fmt);
 }
 if(/\b(accounts?|wallet|bank balance|cash balance|account balance|balances?)\b/.test(t)&&!(/\b(split|group|owe|owes|settle)\b/.test(t))&&intent.test(t)){
   const {bal,total}=accountBalances(data);
   const matches=named(t,data.accounts), as=(matches.length?matches:data.accounts.filter(a=>!a.archived));
   return list(matches.length?"Account balances":`Total active account balance: ${fmt(total)}`,as.map(a=>`${a.name}: ${fmt(bal[a.id])}`),"No accounts found.");
 }
 if(/\b(split|groups?|owe|owes|owed|settlement|settle|shared expenses?)\b/.test(t)&&intent.test(t)){
   const matches=named(t,data.groups), gs=matches.length?matches:data.groups;
   if(/\b(who owes|owes whom|member balances|settlement plan)\b/.test(t))return list("Member balances",gs.slice(0,8).map(g=>`${g.name}: ${Object.entries(groupBalances(g)).map(([m,v])=>`${m} ${v>.009?"gets "+fmt(v):v<-.009?"owes "+fmt(-v):"settled"}`).join(", ")}`),"No split groups yet.");
   return list("Split group balances",gs.slice(0,12).map(g=>{const m=me(g,user), n=m?groupBalances(g)[m]:null;return `${g.name}: shared spend ${fmt(totalSpend(g))}; ${n===null?"choose your member identity":n>0.009?`you get ${fmt(n)}`:n<-.009?`you owe ${fmt(-n)}`:"you are settled"}${g.cloud?" (last synced on this device)":""}`;}),"No split groups yet. Create one in Split.");
 }
 if(/\b(tasks?|to-do|reminders?|grocery list)\b/.test(t)&&intent.test(t)){
   const open=data.tasks.filter(x=>!x.done),due=open.filter(x=>x.due&&x.due<=now);
   const pick=/\b(?:today|due|overdue)\b/.test(t)?due:open;
   return list(`${open.length} open task(s), ${due.length} due or overdue`,pick.slice(0,12).map(x=>`${x.text}${x.due?" · "+x.due:""}`),"No matching open tasks.");
 }
 if(/\b(scheduled|schedule|recurring|upcoming bills|bills (?:are )?due|repeat bills|subscriptions)\b/.test(t)&&intent.test(t)){
   const active=data.rec.filter(x=>x.active!==false).map(x=>({x,date:nextDue(x)})).filter(v=>v.date).sort((a,b)=>a.date.localeCompare(b.date));
   return list("Upcoming scheduled entries",active.slice(0,10).map(({x,date})=>`${date} · ${x.note||x.category} · ${fmt(x.amount)} (${x.type})`),"No upcoming scheduled entries.");
 }
 if(/\b(savings target|savings goal|saving goal)\b/.test(t)&&intent.test(t)){
   const saved=Math.max(0,stats.income-stats.spent),target=Number(data.savingsTarget)||0;
   return target?`Monthly savings target: ${fmt(target)}. Saved from recorded income and expenses: ${fmt(saved)}. ${fmt(Math.max(0,target-saved))} remaining.`:"No savings target set. Open Budgets to set one.";
 }
 if(/\b(category budgets?|budget limits?|budget breakdown|budget status|budget progress|my budgets?)\b/.test(t)&&intent.test(t)){
   const categories=Object.entries(data.catBudgets||{}).filter(([,v])=>v>0);
   return list(`Monthly budget: ${fmt(data.budget)} · spent ${fmt(stats.spent)}`,categories.map(([k,v])=>{const spent=sumOf(exp.filter(x=>x.category===k));return `${k}: ${fmt(spent)} of ${fmt(v)} · ${spent>v?fmt(spent-v)+" over":fmt(v-spent)+" left"}`;}),`Monthly budget: ${fmt(data.budget)} · spent ${fmt(stats.spent)}. No category budgets set.`);
 }
 if(/\b(cash flow|net income|income and expense|monthly summary|financial overview)\b/.test(t)&&intent.test(t))return `This month: income ${fmt(stats.income)}, expenses ${fmt(stats.spent)}, net cash flow ${fmt(stats.income-stats.spent)}${stats.savingsRatePct==null?"":`, savings rate ${stats.savingsRatePct.toFixed(1)}%`}.`;
 if(/\b(recent|latest|last)\s+(?:\d+\s+)?(?:transactions?|records?|expenses?|income entries)\b|\b(show|list) (?:my )?(?:transactions|records)\b/.test(t)){
   let n=Math.min(15,Math.max(1,Number(t.match(/\b(?:last|latest|recent)\s+(\d+)/)?.[1])||5));
   let rows=data.tx.filter(x=>!t.includes("expenses")||x.type==="expense").sort((a,b)=>b.date.localeCompare(a.date));
   return list("Recent records",rows.slice(0,n).map(x=>`${x.date} · ${x.note||x.category} · ${fmt(x.amount)} (${x.type})`),"No matching records yet.");
 }
 return null;
}
export function moneyAmount(value){
 const m=String(value).trim().match(/^(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d{1,2})?)\s*(k|thousand|lakhs?|lacs?|crores?|cr)?$/i);
 if(!m)return null;const u=m[2]?.toLowerCase(),n=Number(m[1].replace(/,/g,""))*(u?/^la/.test(u)?1e5:/^cr/.test(u)?1e7:1e3:1);
 return Number.isFinite(n)&&n>0&&n<=1e12?n:null;
}
export function draftAction(q,data,opts={}){
 let m=q.match(/^(?:please\s+)?(?:set|change|update)\s+(?:my\s+)?(monthly budget|budget|savings target|savings goal)\s+(?:to\s+)?(.+)$/i);
 if(m){const amount=moneyAmount(m[2]);return amount?{type:/sav/i.test(m[1])?"savingsTarget":"budget",amount}:null;}
 m=q.match(/^(?:please\s+)?(?:set|change|update)\s+(?:my\s+)?(.+?)\s+(?:category )?budget\s+(?:to\s+)?(.+)$/i);
 if(m){const category=(opts.expense||Object.keys(data.catBudgets||{})).find(c=>c.toLowerCase()===m[1].trim().toLowerCase()),amount=moneyAmount(m[2]);if(category&&amount)return {type:"catBudget",category,amount};}
 m=q.match(/^(?:please\s+)?(?:add|create)\s+(?:a\s+)?(?:task|to-do|reminder)\s*[: ]\s*(.+)$/i);
 if(m&&m[1].length<=120){const raw=m[1], date=raw.match(/\s+(\d{4}-\d{2}-\d{2}|tomorrow|today)$/i)?.[1]||"";
 const due=date.toLowerCase()==="tomorrow"?addDays(today(),1):date.toLowerCase()==="today"?today():date;
 if(due&&(!Number.isFinite(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due))return null;
 return {type:"task",text:date?raw.slice(0,-date.length).trim():raw.trim(),due,list:data.taskLists.includes("To-Do")?"To-Do":data.taskLists[0]||"To-Do"};}
 return null;
}
