import {test} from 'node:test';
import assert from 'node:assert/strict';
import {research} from '../lib/research.mjs';
test('pesquisa apenas citações oficiais, sem repetir PDFs ou importar páginas de verificação',async()=>{
  const pdf='https://www.ts.gov.mz/teste.pdf';
  const record='https://juris.ts.gov.mz/decisao-teste';
  const links=[pdf+'#page=1',pdf,record,'https://evil.test/teste.pdf','https://www.ts.gov.mz/browser-check/index.html','https://juris.ts.gov.mz/'];
  const result=await research('despedimento',{apiKey:'fake',fetchImpl:async(url,options)=>{
    const request=JSON.parse(options.body);
    assert.equal(request.input,'despedimento');
    assert.deepEqual(request.tools[0].filters.allowed_domains,['ts.gov.mz']);
    return Response.json({status:'completed',output:[{type:'web_search_call',status:'completed'},{type:'message',content:[{text:'https://ts.gov.mz/inventado.pdf',annotations:links.map(url=>({type:'url_citation',url,title:'Exemplo'}))}]}]});
  }});
  assert.deepEqual(result.links.map(x=>x.url),[pdf,record]);
  await assert.rejects(research('teste',{fetchImpl:async()=>Response.json({status:'completed',output:[]})}),{status:502});
});
