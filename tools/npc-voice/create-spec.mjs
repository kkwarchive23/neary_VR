import {writeFile} from 'node:fs/promises';
const lines={
 'whisper-hello':{mode:'whisper',text:'반가워요. 우리 편하게 이야기해요.',emotion:'friendly, intimate and relaxed'},
 'whisper-chat':{mode:'whisper',text:'오늘은 어떻게 지내셨어요?',emotion:'warm curiosity, with a small natural pause'},
 'cards-hello':{mode:'normal',text:'같이 한 판 해봐요.',emotion:'welcoming and lightly playful'},
 'cards-win':{mode:'normal',text:'이번에는 제가 이겼네요.',emotion:'a restrained smile, not gloating'},
 'cards-lose':{mode:'normal',text:'잘하셨어요. 다음 판도 해봐요.',emotion:'friendly encouragement'},
 'cards-draw':{mode:'normal',text:'같은 숫자네요.',emotion:'mild amused surprise'},
 'fishing-hello':{mode:'normal',text:'같이 천천히 기다려봐요.',emotion:'calm and unhurried'},
 'fishing-bite':{mode:'normal',text:'지금이에요. 당겨봐요.',emotion:'quiet alertness, a little quicker'},
 'fishing-caught':{mode:'normal',text:'잡았네요. 축하해요.',emotion:'genuine, gentle delight'},
 'fishing-missed':{mode:'normal',text:'괜찮아요. 다시 해봐요.',emotion:'reassuring and warm'},
 'campfire-hello':{mode:'normal',text:'불 보면서 잠깐 쉬어가요.',emotion:'relaxed, reflective'},
 'campfire-warm':{mode:'normal',text:'한결 따뜻해졌네요.',emotion:'contented and at ease'},
 'campfire-calm':{mode:'normal',text:'잔잔해서 좋네요.',emotion:'softly appreciative'},
};
const ages={20:'a young adult in their mid twenties, clear and light resonance',30:'an adult in their mid thirties, settled, clear resonance',40:'an adult in their mid forties, mature, grounded resonance',50:'an adult in their mid fifties, warm, gently textured resonance',60:'an adult in their mid sixties, mature, gently airy resonance without caricature or frailty'};
const voices=[];
for(const gender of ['female','male'])for(const age of [20,30,40,50,60])for(let variant=0;variant<2;variant++){
 const character=variant?'slightly husky, rounded resonance, measured phrasing and understated falling intonation':'clear, smooth resonance, flowing phrasing and subtle rising intonation';
 voices.push({id:`ko-${gender}-${age}-${variant+1}`,gender,ageGroup:age,variant:variant+1,seed:137+age*17+variant*101+(gender==='male'?700:0),description:`Native Korean ${gender} voice, ${ages[age]}. ${character}. Natural conversational standard Korean, human breath pauses, no announcer delivery.`,ageVerified:false,...(gender==='male'&&age===60&&variant===0?{referenceTrim:{start:2.51,end:8.95,note:'audited word times 2.86-8.60; retain 350ms margins; only for overlong reference'}}:{})});
}
await writeFile(new URL('./spec.json',import.meta.url),JSON.stringify({version:1,whisperReferenceText:lines['whisper-hello'].text,referenceText:'안녕하세요. 함께 천천히 해봐요. 편하게 이야기 나눠요.',voices,lines},null,2)+'\n');
