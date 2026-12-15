import {searchJuris,searchTerms,variant,searchVariants} from '../lib/research.mjs';
test('despedimento mostra a variante sem aguardar pelo portal lento',async()=>{
  assert.deepEqual(searchVariants('despedimento'),['despedimento','despedido','despedir']);
  const slow=Promise.withResolvers();
  const request=url=>{
    const term=url.searchParams.get('queries[freesearch]');
    if(term==='despedimento')return slow.promise;
    if(term==='despedir')return new Response('',{status:500});
    return Response.json({queryRecordCount:47,records:[{ecli:'JURIS:MZ:TS:2025:4',sumario:'<b>Texto</b> público'}]});
  };
  const {pending,groups,notice}=await searchTerms('despedimento',1,false,request,5);
  slow.resolve(Response.json({records:[]}));
  assert.deepEqual(pending,['despedimento']);
  assert.equal(groups[0].term,'despedido');
  assert.equal(groups[0].total,47);
  assert.equal(groups[0].links[0].summary,'Texto público');
  assert.match(notice,/despedir/);
});
test('variantes por expressão, acento, plural e erro de escrita preservam referências',()=>{
  assert.equal(variant('casar'),'casamento');
  assert.equal(variant('divorcio'),'divórcio');
  assert.equal(variant('despedimneto ilícito'),'despedimento ilícito');
  assert.equal(variant('contratos'),'contrato');
  assert.equal(variant('JURIS:MZ:TS:2025:337'),undefined);
});
test('prioriza o termo inicial e limita variantes à primeira página',async()=>{
  const calls=[];
  const request=async url=>{
    calls.push(url.searchParams.get('queries[freesearch]'));
    return Response.json({records:[{ecli:'JURIS:MZ:TS:2025:337'}]});
  };
  const {groups}=await searchTerms('casar',1,false,request);
  assert.deepEqual(groups.map(g=>g.term),['casar','casamento','matrimónio']);
  await searchTerms('casar',1,true,request);
  await searchTerms('casamento',2,false,request);
  assert.deepEqual(calls,['casar','casamento','matrimónio','casar','casamento']);
  const partial=await searchTerms('casar',1,false,url=>
    url.searchParams.get('queries[freesearch]')==='casar'?new Response('',{status:503}):request(url));
  assert.equal(partial.groups[0].term,'casamento');
  assert.match(partial.notice,/casar/);
});
test('JURIS consulta o portal directamente e valida referências e paginação',async()=>{
  const result=await searchJuris('recurso',2,async url=>{
    assert.equal(url.origin,'https://juris.ts.gov.mz');
    assert.equal(url.searchParams.get('queries[freesearch]'),'recurso');
    assert.equal(url.searchParams.get('offset'),'5');
    return Response.json({queryRecordCount:12,records:[{ecli:'JURIS:MZ:TS:2025:6',tribunal:'<b>Tribunal Supremo</b>'},{ecli:'https://evil.test'}]});
  });
  assert.equal(result.total,12);
  assert.deepEqual(result.links,[{title:'JURIS:MZ:TS:2025:6',description:'Tribunal Supremo',url:'https://juris.ts.gov.mz/juris/JURIS:MZ:TS:2025:6/'}]);
  await assert.rejects(searchJuris('recurso',1,async()=>new Response('blocked',{status:403})));
});
import {test} from 'node:test';
import {fetchOfficial} from '../lib/legal.mjs';
test('importa texto do JURIS sem formulário e rejeita ficha sem decisão',async()=>{
  const url='https://juris.ts.gov.mz/juris/JURIS:MZ:TS:2023:1/';
  const read=body=>fetchOfficial(url,{fetchImpl:async()=>new Response(
    '<main>Entrar<h3>JURIS:MZ:TS:2023:1</h3><h4>Relator: Teste</h4><h4>Sumário</h4>Resumo fictício<h4>Decisão Texto Integral</h4>'+body+'</main>',
    {headers:{'content-type':'text/html'}})});
  const result=await read('Decisão fictícia. '.repeat(15)+'<br>Fim.');
  assert.match(result.text,/^JURIS:MZ:[\s\S]*\nFim\.$/);
  await assert.rejects(read('Não disponível.'+' Rodapé'.repeat(30)),/decisão integral/);
});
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
