import test from 'node:test';
import assert from 'node:assert/strict';
import {renderTemplate} from './browser-context.mjs';

const evaluate=(expression,role='ASSOCIATE')=>JSON.parse(JSON.stringify(renderTemplate(expression,{role})));
test('decision tree has actionable steps for each business area',()=>{
 const root=evaluate('decisionTree()');
 assert.equal(root.choices.length,10);
 const leaves=root.choices.flatMap(n=>n.choices);
 assert.ok(leaves.length>=35);
 for(const leaf of leaves){
  assert.ok(leaf.title);
  assert.ok(leaf.steps.length>=2,leaf.title);
 }
});
test('decision destinations are restricted to the role navigation',()=>{
 for(const role of ['ASSOCIATE','AUDITOR','TL','MANAGER','ADMIN']){
  const result=evaluate('visibleDecisionTree(decisionTree(),new Set(workspaceItems().map(([key])=>key)),me.role)',role);
  const allowed=evaluate('workspaceItems().map(([key])=>key)',role);
  for(const leaf of result.choices.flatMap(n=>n.choices)){
   if(leaf.target)assert.ok(allowed.includes(leaf.target),role+': '+leaf.title);
   if(leaf.roles)assert.ok(leaf.roles.includes(role),role+': '+leaf.title);
  }
  if(role==='ASSOCIATE'||role==='AUDITOR'){
   assert.ok(!result.choices.flatMap(n=>n.choices).some(n=>n.title==='Record a verified receipt'));
  }
 }
});
test('decision tree and onboarding are reachable from the help controls',()=>{
 assert.match(renderTemplate('learningBar()'),/data-learning="decision"/);
 assert.match(renderTemplate('learningTip("entry")'),/What should I do/);
});
