/** Publisher variables must affect both measured geometry and the resulting pixels. */
import { expect, test, type Page } from '@playwright/test';
import type { ChartSpec, TableSpec } from '../../packages/core/src';
import type * as Vanilla from '../../packages/vanilla/src';

async function publisher(page: Page) {
  await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
  await page.waitForSelector('[data-theme-chart] svg.oc-chart');
  await page.addStyleTag({content: `
    .publisher-test {
      --brand: #064983;
      --oc-title-size: calc(1em + 12px);
      --oc-title-weight: 700;
      --oc-text: #163848;
      --oc-series-1: var(--brand);
      --oc-font-family: Arial, sans-serif;
      font-size: 18px;
    }
    .publisher-test[data-edition="evening"] {
      --brand: #98132a;
      --oc-text: #581525;
      --oc-title-size: 26px;
    }
  `});
  return page.evaluateHandle(async url=>{
    const {createChart,createTable}:typeof Vanilla=await import(url);
    const section=document.createElement('section');
    section.className='publisher-test';
    document.body.append(section);
    const host=(parent:HTMLElement)=>{
      const div=document.createElement('div');
      div.style.width='680px';
      parent.append(div);
      return div;
    };
    const data=[{town:'Brookton',count:5},{town:'Milton',count:9}];
    const chrome={title:'Rail passengers returned to both towns'};
    const spec:ChartSpec={mark:'bar',animation:false,chrome,data,encoding:{
      x:{field:'town',type:'nominal'},y:{field:'count',type:'quantitative'},
    }};
    const tab:TableSpec={type:'table',animation:false,data,chrome,columns:[{key:'town',label:'Town'},{key:'count',label:'Trips'}]};
    const root=host(section);
    const grid=host(section);
    const other=host(document.body);
    const commits: number[]=[];
    const options={autoResize:false,darkMode:'auto' as const};
    const chart=createChart(root,spec,{...options,onLayoutChange:layout=>commits.push(layout.theme.chrome.title.fontSize)});
    const table=createTable(grid,tab,options);
    const control=createChart(other,spec,{autoResize:false,darkMode:'off',theme:{
      chrome:{title:{fontSize:30,fontWeight:700}},colors:{text:'#163848'},
      fonts:{family:'Arial, sans-serif'},
    }});
    function visible(el:HTMLElement) {
      const title=el.querySelector('.oc-title, .oc-table-title')!;
      const style=getComputedStyle(title);
      return { ink:title instanceof SVGElement ? style.fill : style.color,
        family:style.fontFamily, size:style.fontSize, weight:style.fontWeight };
    }
    function read(){
      return {chart:visible(root),table:visible(grid),control:visible(other),
        area:chart.layout.area,reference:control.layout.area,
        ink:getComputedStyle(root.querySelector('.oc-mark-rect :is(rect, path)')!).fill,
        size:chart.layout.theme.chrome.title.fontSize,dark:chart.layout.theme.isDark,
        tableDark:grid.classList.contains('oc-dark'),otherDark:control.layout.theme.isDark,
        published:commits.at(-1)};
    }
    return {section,root,grid,chart,table,control,read,spec,tab,other};
  },`/@fs${process.cwd()}/packages/vanilla/src/index.ts`);
}

test('a publisher controls chart layout, bar paint and table chrome from one scope',async({page})=>{
  const mount=await publisher(page);
  const before=await mount.evaluate(({read})=>read());
  expect(before.control).toMatchObject({size:'30px',weight:'700',ink:'rgb(22, 56, 72)'});
  expect(before.chart).toEqual(before.control);
  expect(before.table).toEqual(before.control);
  expect(before.area).toEqual(before.reference);
  expect(before.ink).toBe('rgb(6, 73, 131)');
  await mount.evaluate(({section})=>{section.dataset.edition='evening';});
  await expect.poll(()=>mount.evaluate(({read})=>read())).toMatchObject({
    ink:'rgb(152, 19, 42)',size:26,published:26,
    chart:{ink:'rgb(88, 21, 37)',size:'26px'},
    table:{ink:'rgb(88, 21, 37)',size:'26px'},
    control:before.control,
  });
  const exports=await mount.evaluate(async({chart,table})=>[chart.export('svg'),await table.export('svg')]);
  for(const svg of exports) {
    expect(svg).toMatch(/#581525|rgb\(88,\s*21,\s*37\)/i);
    expect(svg).not.toContain('var(--brand');
  }
});

test('system mode follows the owning window with resize disabled',async({page})=>{
  const mount=await publisher(page);
  for(const colorScheme of ['dark','light'] as const){
    await page.emulateMedia({colorScheme});
    const dark=colorScheme==='dark';
    await expect.poll(()=>mount.evaluate(({read})=>read())).toMatchObject({dark,tableDark:dark,otherDark:false});
  }
});

test('a typed appearance can be cleared without overwriting an important publisher declaration',async({page})=>{
  const mount=await publisher(page);
  const state=await mount.evaluate(({chart,root,table,grid,read,spec,tab})=>{
    for (const el of [root,grid]) el.style.setProperty('--oc-title-size','25px','important');
    const appearance={theme:{chrome:{title:{fontSize:32}}}};
    chart.update(spec,{appearance}); table.update(tab,{appearance});
    const authored=read();
    chart.refreshTheme();table.refreshTheme();
    const refreshed=read();
    chart.setTheme({});table.setTheme({});
    const cleared=read();
    const surviving=[root,grid].map(el=>[el.style.getPropertyValue('--oc-title-size'),el.style.getPropertyPriority('--oc-title-size')]);
    for(const el of [root,grid])el.style.removeProperty('--oc-title-size');
    chart.refreshTheme();table.refreshTheme();
    const inherited=read();
    return {authored,refreshed,cleared,surviving,inherited};
  });
  for(const [view,size] of [[state.authored,32],[state.refreshed,32],[state.cleared,25],[state.inherited,30]] as const){
    expect(view.size).toBe(size);
    expect(view.chart.size).toBe(`${size}px`);
    expect(view.table.size).toBe(`${size}px`);
  }
  expect(state.surviving).toEqual([['25px','important'],['25px','important']]);
});

test('nested mounts inherit the publisher and ignore an outer spec',async({page})=>{
  const mount=await publisher(page);
  const state=await mount.evaluate(({chart,root,grid,table,read})=>{
    chart.setTheme({theme:{chrome:{title:{fontSize:40}},colors:{text:'#724216'}}});
    root.append(grid);
    table.refreshTheme();
    return read();
  });
  expect(state.chart).toMatchObject({size:'40px',ink:'rgb(114, 66, 22)'});
  expect(state.table).toEqual(state.control);
});
