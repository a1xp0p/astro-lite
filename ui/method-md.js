import {kinds} from './tool-catalog.js';

const marker='<!-- Astro Lite method v1 ';
export function encodeMethod(m,section){
 const {title,hint,keywords='',always=false,disabled=false}=m;
 const meta=JSON.stringify({section,title,hint,keywords,always,disabled}).replaceAll('>','\\u003e');
 return marker+meta+' -->\n\n'+m.algorithm
}
export function decodeMethod(source,filename,section){
 const text=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 if(!text||text.includes('\0'))throw Error('Нужен непустой текстовый файл Markdown.');
 if(!text.startsWith(marker)){
   const title=text.match(/^#\s+(.+)$/m)?.[1]||filename.replace(/\.md$/i,'');
   return {title,section,algorithm:text,hint:''}
 }
 const [line,...body]=text.split('\n');
 try{
   if(!line.endsWith(' -->'))throw Error();
   const m=JSON.parse(line.slice(marker.length,-4));
   if(!Object.hasOwn(kinds,m.section)||m.section==='builtin'||!body.join('').trim()||
     !['title','hint','keywords'].every(k=>typeof m[k]==='string')||
     !['always','disabled'].every(k=>typeof m[k]==='boolean'))throw Error();
   return {...m,algorithm:body.join('\n').trim()}
 }catch{throw Error('Повреждены данные инструмента Astro Lite. Проверьте первую строку и текст MD.')}
}

// Only render the editor's formatting commands. Imported HTML stays plain text.
export function preview(target,text){
 target.replaceChildren();
 let list=null;
 for(const line of text.split('\n')){
   const [,prefix='',content]=line.match(/^(#{1,3} |[-*] |\d+\. |> )?(.*)$/);
   const tag=prefix.startsWith('#')?'h'+prefix.trim().length:prefix==='> '?'blockquote':prefix?'li':'p';
   if(tag==='li'){
     const type=/^\d/.test(prefix)?'ol':'ul';
     if(list?.localName!==type){list=document.createElement(type);target.append(list)}
   }else list=null;
   const el=document.createElement(tag);
   for(const chunk of content.split(/(\*\*\*?[^*]+\*\*|_[^_]+_|`[^`]+`)/g)){
     const format=chunk.match(/^(\*\*|_|`)(.+)\1$/);
     if(!format){el.append(chunk);continue}
     const inline=document.createElement(format[1]==='**'?'strong':format[1]==='_'?'em':'code');
     inline.textContent=format[2];el.append(inline)
   }
   (list||target).append(el)
 }
}
