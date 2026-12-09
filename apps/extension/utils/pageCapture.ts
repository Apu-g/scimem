/**
 * Runs inside the user-approved active tab via chrome.scripting.executeScript.
 * Must be self-contained: Chrome serializes the function, not its imports.
 * Keep every meaningful rendered region, not just the first article/main node.
 */
export async function extractLocalPage() {
  const url=window.location.href;
  const host=window.location.hostname.toLowerCase();
  const selectedText=typeof window.getSelection==='function'
    ?(window.getSelection()?.toString().trim().slice(0,200_000)??''):'';
  const isConversation=/(^|\.)(chatgpt\.com|openai\.com|claude\.ai|gemini\.google\.com)$/.test(host);

  // Load ordinary lazy page sections. Avoid scrolling chats, where moving
  // the viewport can unmount older virtualized messages.
  if(!isConversation && document.body && typeof window.scrollTo==='function'){
    const oldX=window.scrollX,oldY=window.scrollY;
    try{
      for(let i=0;i<48;i++){
        const height=Math.max(document.documentElement.scrollHeight,document.body.scrollHeight);
        const y=Math.min(i*Math.max(550,Math.floor(window.innerHeight*.85)),height);
        window.scrollTo(0,y);
        await new Promise(resolve=>setTimeout(resolve,65));
        if(y>=height-window.innerHeight)break;
      }
    }finally{
      window.scrollTo(oldX,oldY);
      await new Promise(resolve=>setTimeout(resolve,100));
    }
  }

  const meta=(...selectors:string[])=>{
    for(const selector of selectors){
      const value=document.querySelector<HTMLMetaElement>(selector)?.content?.trim();
      if(value)return value.slice(0,2000);
    }
    return undefined;
  };
  const metadata={
    ...(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href
      ?{canonicalUrl:document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href}:{}),
    ...(meta('meta[name="description"]','meta[property="og:description"]')
      ?{description:meta('meta[name="description"]','meta[property="og:description"]')}:{}),
    ...(meta('meta[name="author"]','meta[property="article:author"]')
      ?{author:meta('meta[name="author"]','meta[property="article:author"]')}:{}),
    ...(meta('meta[property="article:published_time"]','meta[name="datePublished"]')
      ||document.querySelector<HTMLTimeElement>('time[datetime]')?.dateTime
      ?{publishedAt:meta('meta[property="article:published_time"]','meta[name="datePublished"]')
        ||document.querySelector<HTMLTimeElement>('time[datetime]')?.dateTime}:{}),
    ...(meta('meta[property="og:site_name"]')?{siteName:meta('meta[property="og:site_name"]')}:{}),
    ...(document.documentElement.lang?{language:document.documentElement.lang.slice(0,40)}:{}),
  };

  if(!document.body)throw new Error('The active tab has no readable document body.');
  // Never mutate the actual site or transmit form fields/scripts. A scrubbed
  // DOM clone keeps all article sections, code samples, headings and tables.
  const body=document.body.cloneNode(true) as HTMLElement;
  const banned='script,style,noscript,svg,iframe,form,button,input,select,textarea,video,audio,canvas,template,nav,footer,aside,dialog,[role="navigation"],[role="banner"],[role="complementary"],[hidden],[aria-hidden="true"],.cookie-banner,.advertisement,.site-header,.site-footer';
  for(const node of Array.from(body.querySelectorAll(banned)))node.remove();
  const allowed=new Set(['class','id','role','href','alt','title','datetime','data-message-author-role','data-testid']);
  for(const node of Array.from(body.querySelectorAll('*'))){
    for(const attribute of Array.from(node.attributes)){
      if(!allowed.has(attribute.name))node.removeAttribute(attribute.name);
      else if(attribute.value.length>400)node.setAttribute(attribute.name,attribute.value.slice(0,400));
    }
  }

  let html=body.outerHTML;
  let content: string|undefined;
  let captureFormat:'html'|'text'='html';
  // If markup remains very large, serialize the entire readable DOM as text
  // instead of silently truncating closing sections at a fixed HTML offset.
  if(html.length>850_000 || new TextEncoder().encode(html).length>1_000_000){
    const parts:string[]=[];
    const walk=(node:Node):void=>{
      if(node.nodeType===3){
        const value=node.textContent?.replace(/\s+/g,' ').trim();
        if(value)parts.push(value);
        return;
      }
      if(node.nodeType!==1)return;
      const element=node as HTMLElement;
      const tag=element.tagName.toLowerCase();
      if(/^h[1-6]$/.test(tag))parts.push('\n\n'+'#'.repeat(Number(tag[1]))+' ');
      else if(tag==='li')parts.push('\n- ');
      else if(tag==='pre')parts.push('\n\n```\n');
      else if(['p','article','section','main','div','tr','blockquote'].includes(tag))parts.push('\n');
      for(const child of Array.from(node.childNodes))walk(child);
      if(tag==='pre')parts.push('\n```\n');
      else if(['p','article','section','main','div','tr','blockquote'].includes(tag))parts.push('\n');
    };
    walk(body);
    content=parts.join(' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
    if(content.length>500_000)throw new Error('This page exceeds 500,000 readable characters. Save separate sections instead of silently losing the end.');
    html='';
    captureFormat='text';
  }
  return {
    url,title:(document.querySelector('h1')?.textContent?.trim().slice(0,300)||document.title.slice(0,300)),
    html,content,selectedText,metadata,captureFormat,
    captureNote:isConversation?'Only currently rendered chat messages can be captured; some chat apps virtualize older messages.':null,
  };
}
