import fs from 'node:fs/promises';
const key=process.env.OPENDART_API_KEY?.trim()??'';
if (!/^[a-fA-F0-9]{40}$/.test(key)) {
  console.error('Set the OpenDART API key as the OPENDART_API_KEY repository secret.');
  process.exit(1);
}
const now=new Date();
const kst=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const window=[kst.format(new Date(now.getTime()-86400000)),kst.format(now)];
const high=/소송|손해배상|가집행|판매중단|영업(정지|중단)|생산(정지|중단)|공급(중단|계약)|단일판매|임상시험|품목허가|회수|리콜|상장폐지|상장적격성|감사의견|최대주주변경|합병|영업양수|영업양도|전환사채|유상증자|타법인주식및출자증권|신규시설투자|투자판단관련주요경영사항/;
const medium=/주요사항보고서|자율공시|정정|금전대여|담보제공/;
const excluded=/임원ㆍ주요주주특정증권|기업설명회|주식매수선택권부여/;
const seen=new Set();
const candidates=[];
let limit=1;
async function pageData(params) {
  for (let attempt=0;attempt<3;attempt++) {
    try {
      const request=await fetch('https://opendart.fss.or.kr/api/list.json?'+params,{signal:AbortSignal.timeout(18000),redirect:'error'});
      if (!request.ok) throw new Error('HTTP '+request.status);
      return await request.json();
    } catch {
      if (attempt===2) throw new Error('OpenDART request failed.');
      await new Promise(resolve=>setTimeout(resolve,2000*(attempt+1)));
    }
  }
}
try {
  for(let page=1;page<=limit;page++){
    const params=new URLSearchParams({crtfc_key:key,bgn_de:window[0].replaceAll('-',''),end_de:window[1].replaceAll('-',''),last_reprt_at:'N',page_no:String(page),page_count:'100',sort:'date',sort_mth:'desc'});
    const value=await pageData(params);
    if(value.status==='013' && page===1) break;
    if(value.status!=='000') throw new Error('OpenDART response code '+(String(value.status).match(/^\d{3}$/)?.[0]??'unknown'));
    if(!Array.isArray(value.list) || !Number.isInteger(Number(value.total_page)) || Number(value.total_page)<page || Number(value.total_page)>1000) throw new Error('Unexpected page metadata.');
    limit=Number(value.total_page);
    for(const {corp_name,report_nm,rcept_no,rcept_dt} of value.list){
      if(typeof corp_name!=='string' || typeof report_nm!=='string' || typeof rcept_no!=='string' || !/^\d{14}$/.test(rcept_no) || typeof rcept_dt!=='string' || !/^\d{8}$/.test(rcept_dt)) throw new Error('Unexpected public filing fields.');
      if(seen.has(rcept_no)) continue;
      seen.add(rcept_no);
      if(corp_name === '인바이오젠' || (!excluded.test(report_nm) && (high.test(report_nm) || medium.test(report_nm)))) candidates.push({corp_name,report_nm:report_nm.trim(),rcept_no,rcept_dt});
    }
  }
  const data={generated_at_kst:new Date().toISOString(),window,total_disclosures:seen.size,candidates};
  await fs.writeFile('data.json.tmp',JSON.stringify(data,null,2)+'\n');
  await fs.rename('data.json.tmp','data.json');
  console.log('OK total='+seen.size+' candidates='+candidates.length+' window='+window.join('..'));
} catch(error) {
  console.error(error.message);
  process.exitCode=1;
}
