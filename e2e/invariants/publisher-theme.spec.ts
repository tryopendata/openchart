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

test('resolves publisher colors, aliases, calculated tracking and relative units in the owning frame', async ({page}) => {
  await page.goto('/?story=testing--fixtures--theme-chrome&mode=preview');
  await page.waitForSelector('[data-theme-chart] svg.oc-chart');
  const values = await page.evaluate(async url => {
    const {readHostTheme} = await import(url);
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const doc = frame.contentDocument!;
    doc.documentElement.style.fontSize = '20px';
    const publisher = doc.createElement('section');
    const host = doc.createElement('div');
    publisher.style.cssText = `
      font-size:18px; color:#153458; --brand: oklch(50% 0 0);
      --oc-text: currentColor; --oc-axis: var(--brand); --oc-gridline: transparent;
      --oc-series-1:color-mix(in srgb, red 40%, blue); --oc-title-size:calc(1em + 12px);
      --oc-title-tracking:calc(-0.1em + 1px); --oc-eyebrow-size:0.6rem;
      --oc-eyebrow-tracking:0.25em; --oc-subtitle-size:var(--missing);
      --oc-title-weight:var(--circular); --circular:var(--oc-title-weight);
      --oc-series-2:12px; --oc-body-size:normal; --oc-bg:rgba(30,30,30,.5);
    `;
    publisher.append(host);
    doc.body.append(publisher);
    const before = publisher.outerHTML;
    const {hostTheme,issues} = readHostTheme(host, 'off');
    const unchanged = publisher.outerHTML === before;
    frame.remove();
    return {hostTheme,paths:issues.map((issue:{path:string})=>issue.path).sort(),unchanged};
  }, `/@fs${process.cwd()}/packages/vanilla/src/theme/host.ts`);
  expect(values).toEqual({unchanged:true,paths:['/hostTheme/--oc-bg','/hostTheme/--oc-body-size','/hostTheme/--oc-series-2'],
    hostTheme:{'--oc-text':'#153458','--oc-axis':'#636363','--oc-gridline':'rgba(0, 0, 0, 0)',
      '--oc-series-1':'#660099','--oc-title-size':30,'--oc-title-tracking':-2,
      '--oc-eyebrow-size':12,'--oc-eyebrow-tracking':3}});
});

test('a burst of publisher edits commits one coherent edition across twelve charts',async({page})=>{
  const mount=await publisher(page);
  const result=await mount.evaluate(async ({section,spec,chart,table,control},url)=>{
    chart.destroy();
    control.destroy();
    table.destroy();
    const {createChart}:typeof Vanilla=await import(url);
    const editions:string[][]=[];
    const charts=Array.from({length:12},(_,i)=>{
      const el=document.createElement('div');
      el.style.width='680px';
      section.append(el);
      editions.push([]);
      return createChart(el,spec,{autoResize:false,darkMode:'off',onLayoutChange:layout=>{
        const style=getComputedStyle(el.querySelector('.oc-title')!);
        editions[i].push([layout.theme.chrome.title.fontSize,style.fontSize,style.fill].join('/'));
      }});
    });
    const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    await frame();
    section.dataset.edition='evening';
    section.dataset.edition='morning';
    section.dataset.edition='evening';
    await frame();
    await frame();
    await frame();
    const outputs=charts.map(instance=>instance.export('svg').includes('#581525'));
    for (const instance of charts) instance.destroy();
    section.removeAttribute('data-edition');
    await frame();
    await frame();
    return {editions, outputs};
  },`/@fs${process.cwd()}/packages/vanilla/src/index.ts`);
  expect(result.editions).toEqual(Array.from({length:12},()=>['26/26px/rgb(88, 21, 37)']));
  expect(result.outputs).toEqual(Array(12).fill(true));
});

test('table labels and search keep the resolved muted ink after clearing a publisher override', async ({ page }) => {
  const mount = await publisher(page);
  const colors = await mount.evaluate(({ grid, table, tab }) => {
    const read = () => [
      getComputedStyle(grid.querySelector('th')!).color,
      getComputedStyle(grid.querySelector('.oc-table--cards tbody td')!, '::before').color,
      getComputedStyle(grid.querySelector('.oc-table-search input')!, '::placeholder').color,
    ];
    grid.style.width = '330px';
    table.update({ ...tab, search: true });
    return (['off', 'force'] as const).flatMap(darkMode => {
      table.setTheme({ darkMode });
      const defaults = read();
      grid.style.setProperty('--oc-text-muted', '#563014');
      table.refreshTheme();
      const custom = read();
      grid.style.removeProperty('--oc-text-muted');
      table.refreshTheme();
      return [defaults, custom, read()];
    });
  });
  const light = 'rgb(113, 113, 122)', dark = 'rgb(161, 161, 170)', custom = 'rgb(86, 48, 20)';
  expect(colors).toEqual([light, custom, light, dark, custom, dark].map(value => [value, value, value]));
});

test('zero lengths remain explicit and invalid type sizes use the default tracking reference', async ({page}) => {
  await publisher(page);
  const samples = await page.evaluate(async url => {
    const {readHostTheme} = await import(url);
    const host = document.createElement('div');
    host.style.cssText = 'font-size:16px;--oc-border-radius:0px;--oc-title-tracking:calc(1px - 1px);--oc-endpoint-entry-gap:0';
    document.body.append(host);
    const first = readHostTheme(host);
    host.style.setProperty('--oc-title-size','big');
    host.style.setProperty('--oc-title-tracking','-0.02em');
    const second = readHostTheme(host);
    return [first,second];
  }, `/@fs${process.cwd()}/packages/vanilla/src/theme/host.ts`);
  expect(samples[0]).toEqual({hostTheme:{'--oc-border-radius':0, '--oc-title-tracking':0, '--oc-endpoint-entry-gap':0},darkMode:false,issues:[]});
  expect(samples[1].hostTheme['--oc-title-tracking']).toBeCloseTo(-0.52, 3);
  expect(samples[1].issues.map((issue:{path:string})=>issue.path)).toEqual(['/hostTheme/--oc-title-size']);
});

test('chart and table report a publisher problem once until it clears', async ({page}) => {
  const mount = await publisher(page);
  const results = await mount.evaluate(async ({spec,tab},url) => {
    const {createChart,createTable}:typeof Vanilla = await import(url);
    return ([createChart,createTable] as const).flatMap((create,index) =>
      ['structured','text'].map(channel => {
        const source = (index ? tab : spec) as never;
        const host = document.createElement('div');
        host.style.cssText = 'width:680px;height:420px;--oc-title-size:big';
        document.body.append(host);
        const reports:string[]=[];
        const instance = create(host,source,{
          autoResize:false,
          onDiagnostic:channel === 'text' ? undefined : d => { if(d.path?.startsWith('/hostTheme/')) reports.push([d.code,d.path,d.viewport.width].join(' ')); },
          onWarn:msg=>reports.push(msg.split(':')[0]),
        });
        instance.update(source);
        instance.refreshTheme();
        host.style.removeProperty('--oc-title-size');
        instance.refreshTheme();
        host.style.setProperty('--oc-title-size','big');
        instance.refreshTheme();
        instance.destroy();
        return reports;
      }));
  },`/@fs${process.cwd()}/packages/vanilla/src/index.ts`);
  const path = '/hostTheme/--oc-title-size';
  const diagnostic = 'theme.invalid-override ' + path + ' 680';
  expect(results).toEqual([[diagnostic,diagnostic],[path,path],[diagnostic,diagnostic],[path,path]]);
});

test('table controls keep a publisher border until a gridline role wins', async ({ page }) => {
  const mount = await publisher(page);
  const colors = await mount.evaluate(({ section, table, grid, tab }) => {
    section.style.setProperty('--oc-border', '#234567');
    table.update({ ...tab, search: true });
    const color = () => getComputedStyle(grid.querySelector('.oc-table-search input')!).borderTopColor;
    const border = color();
    section.style.setProperty('--oc-gridline', '#315432');
    table.refreshTheme();
    const gridline = color();
    table.setTheme({ theme: { colors: { gridline: '#341225' } } });
    return [border, gridline, color()];
  });
  expect(colors).toEqual(['rgb(35, 69, 103)', 'rgb(49, 84, 50)', 'rgb(52, 18, 37)']);
});
