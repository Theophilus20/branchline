import test from "node:test";
import assert from "node:assert/strict";

test("wallet picker detects multiple providers and uses the chosen Base account",async()=>{
 const bus=new EventTarget(),items=[],stored=new Map(),calls=[];
 globalThis.window=bus;
 globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
 globalThis.localStorage={getItem:()=>null};
 globalThis.sessionStorage={setItem:(k,v)=>stored.set(k,v),getItem:k=>stored.get(k),removeItem:k=>stored.delete(k)};
 globalThis.document={documentElement:{dataset:{}},body:{appendChild(){}},createElement(tag){return {tag,setAttribute(){},appendChild(el){items.push(el)},close(){},remove(){},showModal(){items.find(x=>x.textContent==="Second").onclick()}}}};
 globalThis.fetch=async()=>Response.json({projectId:""});
 function makeWallet(name){const listeners=new Map();return {info:{name,uuid:name,rdns:name},provider:{request:async({method})=>{calls.push([name,method]);return method==='eth_chainId'?'0x2105':['0x1234']},on(event,fn){listeners.set(event,fn)},removeListener(event){listeners.delete(event)},emit(event){listeners.get(event)?.()}}}}
 const wallets=[makeWallet('First'),makeWallet('Second')];
 bus.addEventListener('eip6963:requestProvider',()=>wallets.forEach(detail=>bus.dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail}))));
 const {chooseBase,activeBase,canSignOrders}=await import('../src/baseProvider.js');
 assert.equal(canSignOrders({session:{namespaces:{eip155:{methods:['eth_sendTransaction']}}}}),false);
 assert.equal(canSignOrders({session:{namespaces:{eip155:{methods:['eth_sendTransaction','eth_signTypedData_v4']}}}}),true);
 assert.equal(await chooseBase(),'0x1234');
 assert.equal(await activeBase(),wallets[1].provider);
 assert.deepEqual(calls.map(c=>c[0]),Array(calls.length).fill('Second'));
 assert.ok(items.find(x=>x.textContent==='WalletConnect').disabled);
 let disconnectedAccount='not-cleared';
 bus.addEventListener('branchline:base-account',e=>disconnectedAccount=e.detail);
 wallets[1].provider.emit('disconnect');
 assert.equal(disconnectedAccount,'');
 assert.equal(stored.has('base-provider'),false);
});
