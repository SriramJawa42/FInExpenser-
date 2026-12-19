import assert from "node:assert/strict";
import { handleGroup } from "../api/_lib/groupSync.js";
import { redisStore } from "../api/groups.js";
import { balances } from "../src/splitMath.js";

const storage = new Map();
const store = {
  get: async k => storage.get(k) ?? null,
  cas: async (k, before, after) => {
    if ((storage.get(k) ?? null) !== before) return false;
    storage.set(k, after); return true;
  }
};
const id = "a".repeat(32), owner = "b".repeat(64), friend = "c".repeat(64), stranger = "d".repeat(64);
const api = (token, type, data = {}) => handleGroup(store, { id, token, type, ...data });
const group = { name:"Trip", members:["Sakthi","Ravi"], items:[], log:[], phones:{}, upi:{}, locked:false, tx:[{description:"private"}] };
let a = await api(owner,"create",{group,me:"Sakthi"});
assert(a.admin && !a.group.tx);
await assert.rejects(api(stranger,"read"),{status:403});
let invite = await api(owner,"invite",{member:"Ravi"});
const code = invite.invite.split(".")[1];
let b = await api(friend,"join",{invite:code});
assert.equal(b.me,"Ravi"); assert.equal(b.admin,false);
await assert.rejects(api(stranger,"join",{invite:code}),{status:403});
await assert.rejects(api(friend,"invite",{member:"Sakthi"}),{status:403});
a = await api(owner,"read");
const expense = {id:"dinner",kind:"expense",date:"2026-12-19",desc:"Dinner",cat:"Food",amount:600,paidBy:"Sakthi",split:["Sakthi","Ravi"],mode:"equal"};
const race = await Promise.allSettled([
  api(owner,"mutate",{revision:a.revision,action:{type:"add",item:expense}}),
  api(friend,"mutate",{revision:a.revision,action:{type:"add",item:{...expense,id:"taxi",desc:"Taxi",paidBy:"Ravi",amount:100}}})
]);
assert.equal(race.filter(x=>x.status==="fulfilled").length,1);
assert.equal(race.filter(x=>x.status==="rejected" && x.reason.status===409).length,1);
b = await api(friend,"read");
assert.equal(b.group.items.length,1);
if (b.group.items[0].id === "taxi") {
  b = await api(owner,"mutate",{revision:b.revision,action:{type:"add",item:expense}});
} else {
  b = await api(friend,"mutate",{revision:b.revision,action:{type:"add",item:{...expense,id:"taxi",desc:"Taxi",paidBy:"Ravi",amount:100}}});
}
a = await api(owner,"read");
assert.deepEqual(b.group,a.group);
assert.deepEqual(balances(a.group),{Sakthi:250,Ravi:-250});
b = await api(friend,"mutate",{revision:b.revision,action:{type:"edit",item:{...expense,amount:800},expectedVer:1}});
await assert.rejects(api(owner,"mutate",{revision:b.revision,action:{type:"edit",item:{...expense,amount:900},expectedVer:1}}),{status:409});
a = await api(owner,"read");
assert.deepEqual(balances(a.group),{Sakthi:350,Ravi:-350});
a = await api(owner,"mutate",{revision:a.revision,action:{type:"lock",value:true}});
await assert.rejects(api(friend,"mutate",{revision:a.revision,action:{type:"add",item:{...expense,id:"another"}}}),{status:400});
b = await api(friend,"mutate",{revision:a.revision,action:{type:"settle",item:{id:"payment",kind:"settle",date:"2026-12-19",from:"Ravi",to:"Sakthi",amount:350}}});
assert.deepEqual(balances(b.group),{Sakthi:0,Ravi:0});
a = await api(owner,"read");
assert.deepEqual(a.group,b.group);
assert(!JSON.stringify(a).includes(owner) && !JSON.stringify(b).includes(friend));
const commands = [];
const redis = redisStore({UPSTASH_REDIS_REST_URL:"https://example.invalid",UPSTASH_REDIS_REST_TOKEN:"test"},async (_, init)=>{ commands.push(JSON.parse(init.body)); return {ok:true,json:async()=>({result:1})};});
await redis.get(id); assert.equal(await redis.cas(id,null,"test"),true);
assert.equal(commands[0][0],"GET"); assert.equal(commands[1][0],"EVAL");
console.log("Shared group tests passed: invitation, access restrictions, concurrent updates, stale edits, lock, settlement, and Redis command wiring.");
