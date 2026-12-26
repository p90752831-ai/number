import fs from 'node:fs'
import ts from 'typescript'
import assert from 'node:assert/strict'
import * as pgp from 'openpgp'
const src=fs.readFileSync('lib/secure-chat.ts','utf8')
const js=ts.transpile('export '+src.slice(src.indexOf('function channel(')),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022})
const mod={}
new Function('exports','pgp',js)(mod,pgp)
const make=async name=>(await pgp.generateKey({type:'ecc',curve:'curve25519Legacy',userIDs:[{name}],format:'object'})).privateKey
const a=await make('Alice'),b=await make('Bob'),c=await make('Carol')
const ab=mod.channel('a','b',a,b.toPublic()),ba=mod.channel('b','a',b,a.toPublic())
const body='Привет 🔐'.repeat(50),encrypted=await ab.seal(body)
assert(!encrypted.includes(body)&&encrypted.length<10000)
assert.equal(await ba.open(encrypted,false),body)
assert.equal(await ab.open(encrypted,true),body)
await assert.rejects(mod.channel('c','a',c,a.toPublic()).open(encrypted,false))
await assert.rejects(mod.channel('b','a',b,c.toPublic()).open(encrypted,false))
await assert.rejects(mod.channel('b','c',b,a.toPublic()).open(encrypted,false))
console.log('OpenPGP roundtrip, recipient, signature and context OK')
