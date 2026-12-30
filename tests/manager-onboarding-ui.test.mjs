import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
test('manager onboarding displays fixed manager and team leader selection',async()=>{
 let html='';
 const context={
  me:{id:2,role:'MANAGER',team_id:10,name:'Manager'},
  teams:[{id:10,name:'North'}],
  users:[{id:3,name:'Leader',role:'TL',team_id:10,active:1},{id:4,name:'Associate',role:'ASSOCIATE',team_id:10,active:1}],
  api:async()=>[],layout:x=>{html=x},title:(a,b)=>a+' '+b,
  E:String,human:String,employeeCode:id=>'BI-EMP-'+id,
  select:(name,label,options)=>'<select name="'+name+'">'+JSON.stringify(options)+'</select>',
  field:()=>'',button:()=>'',table:(a,b)=>JSON.stringify(b),reportingFields:()=>''
 };
 vm.createContext(context);
 vm.runInContext(source.slice(source.indexOf('let lastInvitation=null;'),source.indexOf('async function notifications('))+
 source.slice(source.indexOf('function reportingOptions('),source.indexOf('async function editReporting(')),context);
 await vm.runInContext('team()',context);
 assert.match(html,/name="manager_id" value="2"/);
 assert.match(html,/name="tl_id"/);
 assert.match(html,/Leader/);
 assert.doesNotMatch(html,/data-form="newteam"|Advanced manual account creation/);
});
