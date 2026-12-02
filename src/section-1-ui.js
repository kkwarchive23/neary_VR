import {enterUI} from './ui-motion.js';
import './entry.css';
import './space-tutorial.css';
import './section-1-ui.css';
import './ui-centering.css';

const asset=file=>`${import.meta.env.BASE_URL}ui/section-1/${file}`;
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const SECTION_ONE_VIEWS=Object.freeze([
  {id:'create-server',label:'서버 생성',node:'395:518',width:594,height:192},
  {id:'content',label:'콘텐츠 선택',node:'409:779',width:642,height:600},
  {id:'content-selected',label:'콘텐츠 선택 상태',node:'409:859',width:596,height:600},
  {id:'visibility',label:'공개 범위',node:'409:786',width:594,height:230},
  {id:'server-created',label:'서버 생성 완료',node:'409:783',width:594,height:116},
  {id:'place',label:'만날 장소',node:'395:84',width:902,height:600},
  {id:'schedule',label:'만날 시간',node:'395:110',width:906,height:600},
  {id:'complete',label:'작당모의 완료',node:'395:161',width:594,height:600},
]);
const button=(label,action,secondary=false)=>`<button type="button" class="entry-button${secondary?' secondary':''}" data-section-action="${action}">${label}</button>`;
const actions=content=>`<div class="entry-actions space-tutorial-actions section-one-actions">${content}</div>`;
const copy=(title,body='')=>`<div class="space-tutorial-copy section-one-copy"><h1 id="section-one-title">${title}</h1>${body?`<p class="space-tutorial-body">${body}</p>`:''}</div>`;
const search=(placeholder,kind)=>`<label class="section-one-search"><img class="section-one-icon" src="${asset('search.svg')}" width="18" height="18" alt=""><input type="search" name="${kind}" placeholder="${placeholder}" aria-label="${placeholder}" autocomplete="off"></label>`;
const choice=(id,label,thumbnail)=>`<button type="button" class="section-one-content-choice" data-content="${id}" data-section-action="select-content" aria-pressed="false"><span class="section-one-choice-image"><img src="${thumbnail??asset(id==='fishing'?'fishing.png':'campfire.png')}" alt="" draggable="false"></span><span class="section-one-choice-shade"></span><span class="section-one-choice-label">${label}</span></button>`;

/** Prepared UI only. The host decides when to mount it and what actions do. */
export function mountSectionOne(root,{view='create-server',nickname='채영짱',onAction=()=>{},activities=['fishing','campfire'],selectedContent=null,thumbnails={},completion=null}={}){
  const definition=SECTION_ONE_VIEWS.find(item=>item.id===view)??SECTION_ONE_VIEWS[0];view=definition.id;
  let disposed=false,selected=selectedContent??(view==='content-selected'?activities[0]:null);
  const panel=document.createElement('section');
  panel.className=`entry-card space-tutorial-card section-one-card section-one-${view}`;
  panel.dataset.sectionView=view;panel.dataset.figmaNode=definition.node;
  panel.setAttribute('aria-labelledby','section-one-title');
  let markup;
  switch(view){
    case 'create-server':markup=copy('새로운 서버를 생성하시겠어요?')+actions(button('더 구경하기','cancel-server',true)+button('네','confirm-server'));break;
    case 'content':case 'content-selected':
      markup=copy('원하는 콘텐츠를 골라보세요.','함께 하고 싶은 콘텐츠를 선택하세요.')+`<div class="section-one-content-choices" role="group" aria-label="콘텐츠 선택">${activities.map(id=>choice(id,({fishing:'낚시하기',campfire:'불멍하기',cards:'카드게임'})[id],thumbnails[id])).join('')}</div>`;break;
    case 'visibility':markup=copy('모든 사람에게 공개할까요?','모든 사람에게 공개할 경우, 썸네일에도 보여요.')+actions(button('원하는 사람만','visibility-private',true)+button('모든 사람에게','visibility-public'));break;
    case 'server-created':markup=copy('새로운 서버가 생성되었습니다!');break;
    case 'place':
      markup=`<div class="section-one-meetup-columns"><div class="section-one-place-map"><img class="section-one-place-map-image" src="${asset('place-map.png')}" alt="장소 선택 지도 미리보기">${search('장소 검색하기','place-search')}</div><div class="section-one-meetup-sidebar"><div class="section-one-place-options">${copy('어디에서 만날까요?')}<div class="section-one-place-choice"><div class="section-one-place-information"><div class="section-one-place-thumbnail"><img src="${asset('cafe.png')}" alt="아댜댜카페"></div><div class="section-one-place-description"><p>아댜댜카페</p><p>경기도 광명시 우경로 23 3층</p></div></div><button type="button" class="section-one-remove" data-section-action="remove-place" aria-label="선택한 장소 지우기"><img class="section-one-icon" src="${asset('remove.svg')}" width="24" height="24" alt=""></button></div></div>${button('다음','place-next')}</div></div>`;break;
    case 'schedule':
      markup=`<div class="section-one-meetup-columns"><div class="section-one-calendar"><img class="section-one-calendar-map" src="${asset('place-map.png')}" alt=""><div class="section-one-calendar-image"><img src="${asset('calendar.png')}" alt="2020년 10월 달력 디자인, 8일 선택"></div>${search('날짜 검색하기','date-search')}</div><div class="section-one-meetup-sidebar"><div class="section-one-schedule-options">${copy('언제 만날까요?','캘린더에서 원하는 날짜를<br>선택하고 만날 시간을 선택하세요.')}<div class="section-one-time-options" role="group" aria-label="만날 시간">${Array.from({length:14},(_,i)=>{const time=`${String(i+9).padStart(2,'0')}:00`;return `<button type="button" data-section-action="select-time" data-time="${time}" aria-pressed="false">${time}</button>`;}).join('')}</div></div>${actions(button('이전','schedule-back',true)+button('완료','schedule-complete'))}</div></div>`;break;
    case 'complete':
      markup=`${copy(completion?escape(completion.title):`[${escape(nickname)}]과 작당모의 완료!`)}<img class="section-one-complete-map" src="${asset(completion?'place-map.png':'meeting-map.png')}" alt="${completion?escape(completion.placeName)+' 약속 장소 지도':'우마이도 건대점 약속 장소 지도'}"><div class="section-one-complete-details"><h2>${completion?escape(completion.placeName):'우마이도 건대점'}</h2><p>${completion?escape(completion.when):'2026.10.03.(화) 오후 17:00'}</p></div>`;break;
  }
  if(activities.length===1&&(view==='content'||view==='content-selected'))panel.classList.add('single-content');
  panel.innerHTML=markup;root.replaceChildren(panel);enterUI(panel,{step:true});
  function selectContent(id){
    selected=id;panel.classList.toggle('has-content-selection',Boolean(id));
    panel.querySelectorAll('[data-content]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.content===id)));
  }
  if(selected)selectContent(selected);
  function click(event){
    const control=event.target.closest('[data-section-action]');if(!control||!panel.contains(control))return;
    const action=control.dataset.sectionAction;
    if(action==='select-content')selectContent(control.dataset.content);
    if(action==='select-time')panel.querySelectorAll('[data-time]').forEach(button=>button.setAttribute('aria-pressed',String(button===control)));
    if(action==='remove-place')panel.querySelector('.section-one-place-choice').hidden=true;
    const detail={action,view,content:selected,time:control.dataset.time??null};
    onAction(detail);panel.dispatchEvent(new CustomEvent('section-one-action',{bubbles:true,detail}));
  }
  panel.addEventListener('click',click);
  return{panel,get selectedContent(){return selected;},dispose(){if(disposed)return;disposed=true;panel.removeEventListener('click',click);panel.remove();}};
}
