import {createNpcConversation,localConversationEndpoint} from './npc-conversation.js';
import {createGeminiConversation,geminiTokenEndpoint} from './npc-gemini-conversation.js';

export function createNpcConnection({voice,provider='gemini',localUrl,geminiUrl,origin}){
 if(provider==='local')return createNpcConversation({voice,endpoint:localConversationEndpoint(localUrl,origin)});
 if(provider!=='gemini')throw Error('지원하지 않는 NPC 음성 연결입니다.');
 return createGeminiConversation({voice,endpoint:geminiTokenEndpoint(geminiUrl,origin)});
}
