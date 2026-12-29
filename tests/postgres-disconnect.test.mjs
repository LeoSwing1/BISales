import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {pgTransaction} from '../postgres.mjs';

function mockClient(){
 const client=new EventEmitter();
 client.queries=[];
 client.query=async sql=>{client.queries.push(sql);return {rows:[]}};
 client.release=error=>{client.releaseError=error;client.released=true};
 return client;
}

test('transaction releases a healthy client after commit',async()=>{
 const client=mockClient();
 const result=await pgTransaction({connect:async()=>client},async()=>42);
 assert.equal(result,42);
 assert.ok(client.queries.includes('COMMIT'));
 assert.equal(client.released,true);
 assert.equal(client.releaseError,undefined);
 assert.equal(client.listenerCount('error'),0);
});

test('checked-out disconnect rejects and discards client',async()=>{
 const client=mockClient();
 const reset=Object.assign(new Error('connection reset'),{code:'ECONNRESET'});
 await assert.rejects(pgTransaction({connect:async()=>client},async()=>{
  client.emit('error',reset);
 }),error=>error===reset);
 assert.equal(client.releaseError,reset);
 assert.ok(!client.queries.includes('COMMIT'));
 assert.equal(client.listenerCount('error'),0);
});

test('query failure rolls back and releases the client',async()=>{
 const client=mockClient();
 const failure=new Error('query failed');
 await assert.rejects(pgTransaction({connect:async()=>client},async()=>{throw failure}),error=>error===failure);
 assert.ok(client.queries.includes('ROLLBACK'));
 assert.equal(client.released,true);
});
