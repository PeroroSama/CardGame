function showAssistantsCatalog(){
 const catalog=window.ASSISTANT_CATALOG,order=['普通','罕见','稀有','至高'];
 const rows=catalog.slice().sort((a,b)=>order.indexOf(a[4])-order.indexOf(b[4])).map(a=>'<tr><td><b>'+a[0]+'</b><br><span class="quality-badge quality-'+qualityClass(a[4])+'">'+a[4]+'</span></td><td>'+a[1]+'</td><td>'+a[3]+' / '+(a[3]+2)+' / '+(a[3]+3)+' / '+(a[3]+5)+'</td></tr>').join('');
 showModal('助手图鉴','共 '+catalog.length+' 名助手。价格依次为无印、厚分、高倍、连倍或增员。','▦',[]);
 document.getElementById('modalShop').innerHTML='<div style="max-height:62vh;overflow:auto"><table class="type-table"><thead><tr><th>助手 / 品质</th><th>效果</th><th>筹码价格</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
 document.getElementById('modalActions').innerHTML='<button class="btn primary" id="closeAssistantGuide">关闭</button>';
 document.getElementById('closeAssistantGuide').onclick=()=>document.getElementById('veil').classList.remove('show');
}
document.getElementById('viewAssistants').onclick=showAssistantsCatalog;
