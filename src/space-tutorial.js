import './space-tutorial.css';
import {enterUI,removeUI,settleUI} from './ui-motion.js';
import {createPlazaTutorialState} from './plaza-tutorial-state.js';
import {createSpatialNoticeState} from './spatial-notice-state.js';

export function createSpaceTutorial({layout,onModalChange,onCreateMeeting}) {
  const state=createPlazaTutorialState(layout);
  const spatial=createSpatialNoticeState(layout);
  const notices=[
    {id:'relationship',title:'이곳은 관계의 방입니다!',body:'각 관계의 방을 구경하고 궁금한 방을 선택하여 시간을 가져보세요.'},
  ];
  let root=null,timedRoot=null,currentNotice=null,relationshipPhase=null,crossroadsPhase=null,preparedView=null,disposed=false;
  const button=(label,action,secondary=false)=>`<button class="entry-button${secondary?' secondary':''}" type="button" data-tutorial-action="${action}">${label}</button>`;
  const active=()=>state.active||relationshipPhase!==null||crossroadsPhase!==null;
  function removeTimedNotice(){removeUI(timedRoot);timedRoot=null;currentNotice=null;}
  function updateNoticeTime(){
    // Keep the original five visible seconds. A keyboard user who has focused
    // the new action must be able to finish reading and activate it.
    const readingAction=currentNotice?.id==='relationship'&&timedRoot?.contains(document.activeElement);
    if(spatial.tick(performance.now(),!document.hidden&&!readingAction))removeTimedNotice();
  }
  document.addEventListener('visibilitychange',updateNoticeTime);
  function showNotice(notice){
    currentNotice=notice;timedRoot=document.createElement('section');
    timedRoot.className=`entry-overlay space-tutorial-overlay timed-tutorial-overlay ${notice.id}-tutorial-overlay`;
    timedRoot.dataset.tutorialStep=notice.id;
    timedRoot.setAttribute('role','status');timedRoot.setAttribute('aria-live','polite');timedRoot.setAttribute('aria-atomic','true');
    const introduction=notice.id==='relationship';
    timedRoot.innerHTML=`<div class="entry-card space-tutorial-card timed-tutorial-card ${notice.id}-tutorial-card"><div class="space-tutorial-copy"><h1>${notice.title}</h1><p class="space-tutorial-body">${notice.body}</p></div>${introduction?`<div class="entry-actions relationship-intro-actions">${button('관계의 방이 뭐예요?','relationship-next')}</div>`:''}</div>`;
    if(introduction)timedRoot.addEventListener('click',event=>{if(event.target.closest('[data-tutorial-action="relationship-next"]'))showRelationshipDetails();});
    document.body.append(timedRoot);enterUI(timedRoot);updateNoticeTime();
  }
  function ensureModalRoot(){
    if(!root){
      root=document.createElement('section');root.className='entry-overlay space-tutorial-overlay';
      root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');
      root.addEventListener('click',click);root.addEventListener('keydown',key);document.body.append(root);
    }
    preparedView?.dispose();preparedView=null;
    root.setAttribute('aria-labelledby','space-tutorial-title');root.setAttribute('aria-describedby','space-tutorial-body');
  }
  function focusTitle(){const title=root.querySelector('h1');title?.setAttribute('tabindex','-1');title?.focus({preventScroll:true});}
  function render(){
    ensureModalRoot();
    const retained=state.phase==='gathering'&&root.dataset.tutorialStep==='plaza';
    root.dataset.tutorialStep=state.phase;
    if(state.phase==='calendar'){
      root.removeAttribute('aria-describedby');
      root.innerHTML=`<div class="entry-card entry-notice"><h1 id="space-tutorial-title" tabindex="-1">캘린더 기능은 준비 중이에요.</h1><div class="entry-actions">${button('알겠어요','close')}</div></div>`;
    }else{
      const plaza=state.phase==='plaza';
      const title=plaza?'이곳은 광장입니다!':'[작당모의]를 알려드릴게요.';
      const body=plaza?'자유롭게 돌아다니고, 원하는 사람과 대화해 보세요.<br>잘 맞는 사람과는 [작당모의]를 할 수도 있어요.':'실제로 만남을 이어갈 수 있도록 돕는 기능이에요.<br>이후 캘린더에서 확인할 수도 있어요.';
      const actions=plaza?button('작당모의가 뭐예요?','next'):button('캘린더 보기','calendar',true)+button('알겠어요','close');
      if(retained){
        // Keep the actual backdrop/card in place, including on very fast clicks.
        settleUI(root);
        root.querySelector('h1').textContent=title;
        root.querySelector('.space-tutorial-body').innerHTML=body;
        root.querySelector('.space-tutorial-actions').innerHTML=actions;
        for(const content of root.querySelectorAll('.space-tutorial-copy,.space-tutorial-actions'))enterUI(content,{step:true,distance:3});
      }else root.innerHTML=`<div class="entry-card space-tutorial-card"><div class="space-tutorial-copy"><h1 id="space-tutorial-title">${title}</h1><p id="space-tutorial-body" class="space-tutorial-body">${body}</p></div><div class="entry-actions space-tutorial-actions">${actions}</div></div>`;
    }
    focusTitle();if(!retained)enterUI(root,{step:true});
  }
  function showRelationshipDetails(){
    if(disposed)return;
    const wasActive=active();spatial.markSeen('room-selection');spatial.dismiss();removeTimedNotice();
    relationshipPhase='details';ensureModalRoot();root.dataset.tutorialStep='relationship-details';
    root.innerHTML=`<div class="entry-card space-tutorial-card relationship-details-card"><div class="space-tutorial-copy"><h1 id="space-tutorial-title">[관계의 방]을 알려드릴게요.</h1><p id="space-tutorial-body" class="space-tutorial-body">실제로 만남 전에 알아갈 수 있도록 돕는 기능이에요.<br>돌아다니며, 이미 형성된 방에 들어가거나 새로 만들어 볼 수 있어요.</p></div><div class="entry-actions space-tutorial-actions">${button('만들기','relationship-create',true)}${button('구경하기','relationship-browse')}</div></div>`;
    if(!wasActive)onModalChange(true);focusTitle();enterUI(root,{step:true});
  }
  function showCrossroads(phase='intro'){
    if(disposed)return;
    const wasActive=active(),retained=crossroadsPhase!==null;crossroadsPhase=phase;spatial.dismiss();removeTimedNotice();ensureModalRoot();
    const intro=phase==='intro',title=intro?'이곳은 교차로입니다!':'[콘텐츠]를 알려드릴게요.';
    const body=intro?'각자 편안한 시간을 보내다가 합석할 수 있는 곳이에요.<br>콘텐츠를 즐기며 시간을 보내보세요.':'의자를 눌러 착성후,<br>테이블 위에 올려진 콘텐츠들 중 하나를 선택하여 즐기세요.';
    const actions=intro?button('콘텐츠를 어떻게 즐겨요?','crossroads-next'):button('알겠어요','close');
    root.dataset.tutorialStep=intro?'crossroads':'crossroads-details';root.dataset.figmaNode=intro?'459:62':'459:69';
    if(retained){
      settleUI(root);root.querySelector('h1').textContent=title;root.querySelector('.space-tutorial-body').innerHTML=body;root.querySelector('.space-tutorial-actions').innerHTML=actions;
      for(const node of root.querySelectorAll('.space-tutorial-copy,.space-tutorial-actions'))enterUI(node,{step:true,distance:3});
    }else root.innerHTML=`<div class="entry-card space-tutorial-card crossroads-tutorial-card"><div class="space-tutorial-copy"><h1 id="space-tutorial-title">${title}</h1><p id="space-tutorial-body" class="space-tutorial-body">${body}</p></div><div class="entry-actions space-tutorial-actions">${actions}</div></div>`;
    if(!wasActive)onModalChange(true);focusTitle();if(!retained)enterUI(root,{step:true});
  }
  function close(){
    if(crossroadsPhase!==null)crossroadsPhase=null;
    else if(relationshipPhase!==null)relationshipPhase=null;
    else if(!state.dismiss())return;
    preparedView?.dispose();preparedView=null;removeUI(root);root=null;onModalChange(false);
  }
  function click(event){
    const action=event.target.closest('[data-tutorial-action]')?.dataset.tutorialAction;
    if(action==='relationship-create'){close();onCreateMeeting?.();}
    else if(action==='relationship-browse')close();
    else if(action==='crossroads-next'&&crossroadsPhase==='intro')showCrossroads('details');
    else if(action==='next'&&state.next())render();
    else if(action==='calendar'&&state.calendar())render();
    else if(action==='close')close();
  }
  function key(event){
    if(event.key==='Escape'){event.preventDefault();close();return;}
    if(event.key!=='Tab')return;
    const controls=[...root.querySelectorAll('button,input,[tabindex="0"]')],index=controls.indexOf(document.activeElement);
    if(!controls.length)return;
    if(event.shiftKey&&index<=0){event.preventDefault();controls.at(-1).focus();}
    else if(!event.shiftKey&&(index<0||index===controls.length-1)){event.preventDefault();controls[0].focus();}
  }
  return {
    get active(){return active();},
    observe(position,{suppressed=false}={}){
      if(disposed)return;updateNoticeTime();
      if(suppressed){spatial.dismiss();removeTimedNotice();return;}
      if(spatial.observe(position,{blocked:active()})){
        removeTimedNotice();const next=spatial.current;
        // Module-local meeting actions replace the automatic entrance modal.
        // The optional introduction still opens the existing explanation.
        if(next?.id==='crossroads')showCrossroads();
        else if(next?.id==='room-selection'){if(!onCreateMeeting)showRelationshipDetails();}
        else if(next)showNotice(notices.find(notice=>notice.id===next.id));
      }
      if(currentNotice||active())return;
      if(state.observe(position)){onModalChange(true);render();}
    },
    dispose(){
      if(disposed)return;disposed=true;if(active())close();preparedView?.dispose();preparedView=null;root?.remove();root=null;
      spatial.dispose();removeTimedNotice();document.removeEventListener('visibilitychange',updateNoticeTime);
    },
  };
}
