import {mountSectionOne,SECTION_ONE_VIEWS} from './section-1-ui.js';
import './section-1-preview.css';

const params=new URLSearchParams(location.search),root=document.getElementById('section-one-root');
const navigation=document.createElement('nav');navigation.className='section-one-preview-navigation';navigation.setAttribute('aria-label','Section 1 화면');
navigation.innerHTML=SECTION_ONE_VIEWS.map(view=>`<a href="#${view.id}" data-view="${view.id}">${view.label}</a>`).join('')+'<button type="button" data-background>공간 배경</button>';
const stage=document.createElement('div');stage.className='entry-overlay section-one-preview-stage';
document.body.append(navigation);root.append(stage);
let mounted;
function render(){
  const view=SECTION_ONE_VIEWS.find(view=>`#${view.id}`===location.hash)?.id??'create-server';
  mounted?.dispose();mounted=mountSectionOne(stage,{view});
  navigation.querySelectorAll('[data-view]').forEach(link=>{if(link.dataset.view===view)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});
  document.title=`${SECTION_ONE_VIEWS.find(item=>item.id===view).label} · Section 1`;
}
function toggleBackground(){
  const enabled=stage.classList.toggle('has-space-background');navigation.querySelector('[data-background]').setAttribute('aria-pressed',String(enabled));
  stage.style.setProperty('--section-one-backdrop',enabled?`url("${import.meta.env.BASE_URL}ui/entry/space-backdrop.png")`:'none');
}
navigation.querySelector('[data-background]').addEventListener('click',toggleBackground);
if(params.get('present')==='1')navigation.hidden=true;
if(params.get('background')==='space')toggleBackground();
addEventListener('hashchange',render);render();
addEventListener('pagehide',event=>{if(!event.persisted){mounted?.dispose();removeEventListener('hashchange',render);}});
