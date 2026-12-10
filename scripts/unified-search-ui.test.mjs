import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as recentSearches from '../src/lib/recent-searches.ts';
import { priceLabel, priceSymbol } from '../src/lib/discovery.ts';

const ids = ['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003'];
const city = { id: 'vancouver', name: '밴쿠버', englishName: 'Vancouver' };
const item = (kind='business', id=ids[0], extra={}) => ({ kind, id, cityId: city.id, title: '지모코', subtitle: '오스틴 지점', ...extra });
const page = (items=[item()],hasMore=false,nextOffset=items.length) => ({items,hasMore,nextOffset});
const settle = () => new Promise(setImmediate);
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree,...Object.values(tree).flatMap(value=>Array.isArray(value)?value.flatMap(nodes):nodes(value))];
const text = tree => tree==null||typeof tree==='boolean'?'':typeof tree==='string'||typeof tree==='number'?String(tree):Array.isArray(tree)?tree.map(text).join(' '):text(tree.props?.children);
const control = (tree,id) => nodes(tree).find(node=>node.props?.testID===id||node.props?.analyticsId===id);
const catalog=[{id:'osm:node:9',cityId:'vancouver',name:'Café Lumière',latitude:49.28,longitude:-123.12}];
function screen({load=async()=>page(),initialQuery='',initialKind='all'}={}) {
  const file=new URL('../src/components/unified-search.tsx',import.meta.url);assert(existsSync(file),'Unified search UI is not implemented');
  const slots=[],cleanups=[],passive=[],timers=[],calls=[],routes=[],feedback=[],stored=new Map();
  let at=0,defer=false,focused=true,account='viewer',loading=false,hidden=()=>false;
  const hooks={
    useState(initial){const i=at++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value;}];},
    useRef(initial){const i=at++;return slots[i]??={current:initial};},
    useMemo(fn,deps){const i=at++;if(!slots[i]||deps.some((value,n)=>value!==slots[i].deps[n]))slots[i]={value:fn(),deps};return slots[i].value;},
    useEffect(fn,deps){const i=at++;if(!slots[i]||deps.some((value,n)=>value!==slots[i][n])){slots[i]=deps;const run=()=>{if(slots[i]!==deps)return;cleanups[i]?.();cleanups[i]=fn();};if(defer)passive.push(run);else run();}},
    useLayoutEffect(fn,deps){const i=at++;if(!slots[i]||deps.some((value,n)=>value!==slots[i][n])){cleanups[i]?.();slots[i]=deps;cleanups[i]=fn();}},
  };
  const modules={
    react:hooks,'react/jsx-runtime':{jsx:(type,props,key)=>({type,props,key}),jsxs:(type,props,key)=>({type,props,key})},
    'react-native':{View:'View',ScrollView:'ScrollView',TextInput:'TextInput',Keyboard:{dismiss(){}},Platform:{OS:'ios'},StyleSheet:{create:x=>x,flatten:x=>Object.assign({},...[x].flat(Infinity).filter(Boolean)),hairlineWidth:1},useWindowDimensions:()=>({width:390,fontScale:1})},
    'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'expo-image':{Image:'Image'},'expo-symbols':{SymbolView:'Symbol'},'@/components/symbol-view':{SymbolView:'Symbol'},
    'expo-router':{useIsFocused:()=>focused,useRouter:()=>({push:route=>routes.push(route),canGoBack:()=>true,back:()=>routes.push('back'),replace:route=>routes.push(route)})},
    '@/components/analytics-controls':{Pressable:'Pressable',FlatList:'FlatList'},'@/components/page-header':{PageHeader:'PageHeader'},'@/components/selection-chip':{SelectionChip:'Chip'},'@/components/state-card':{StateCard:'StateCard'},'@/components/themed-text':{ThemedText:'Text'},'@/components/gling-loader':{GlingLoader:'Loader'},'@/components/post-zoom-link':{PostZoomLink:'PostZoomLink'},'@/components/price-sheet':{PriceSheet:'PriceSheet'},'@/lib/discovery':{priceLabel,priceSymbol},
    '@/constants/theme':{Spacing:{one:4,two:8,three:12,four:16,five:20,six:24},MaxContentWidth:800},'@/constants/design-system':{ControlMotion:{settleMs:180},ControlStyles:{icon:{},pill:{},field:{},action:{}},ControlMetrics:{touch:44},IconSize:{toolbar:21},Typography:{body:{fontSize:16}}},
    '@/hooks/use-language':{useLanguage:()=>({language:'ko',tr:x=>x})},'@/hooks/use-theme':{useTheme:()=>({})},'react-native-reanimated':{useReducedMotion:()=>false},'@/hooks/use-reveal-chip':{useRevealChip:kind=>({scroll:{revealing:kind},chip:key=>`layout:${key}`})},'@/components/clay': { useClay: () => false, useClayBox: () => false, ClayIcon: () => null, ClayPillFill: () => null, ClayBoxFill: () => null, ClayCoinFill: () => null, ClayControlFill: () => null, ClayPhoto: () => null },'@/hooks/use-content-visibility':{useContentVisibility:()=>hidden},
    '@/lib/auth':{useAuth:()=>({isAuthed:!!account,isAuthLoading:loading,me:{id:account??'guest'}})},'@/lib/mock':{CITIES:[city,{id:'toronto',name:'토론토',englishName:'Toronto'}]},
    '@/lib/supabase':{supabase:{}},'@/lib/interaction-feedback':{useInteractionFeedback:()=>({play:value=>feedback.push(value)})},
    '@/lib/unified-search':{loadUnifiedSearch:(_client,options)=>{calls.push(options);return load(options);}},
    '@/components/city-place-photo':{CityPlacePhoto:'CityPlacePhoto'},'@/lib/city-places':{getCityPlaces:cityId=>cityId===city.id?catalog:[]},
    '@react-native-async-storage/async-storage':{__esModule:true,default:{getItem:async key=>stored.get(key)??null,setItem:async(key,value)=>{stored.set(key,value);}}},'@/lib/recent-searches':recentSearches,
    '@/lib/neighborhoods':{nearestNeighborhood:(cityId,pin)=>cityId==='vancouver'&&pin.latitude===49.28?{nameKo:'개스타운'}:null,neighborhoodName:area=>area.nameKo},
  };
  const exports={},code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  vm.runInNewContext(code,{exports,AbortController,Symbol,Map,Set,setTimeout:fn=>{const timer={fn,active:true};timers.push(timer);return timer;},clearTimeout:timer=>{timer.active=false;},require:name=>{assert(name in modules,name);return modules[name];}});
  return{calls,routes,feedback,stored,account(value){account=value;},focus(value){focused=value;},loading(value){loading=value;},hide(fn){hidden=fn;},defer(value){defer=value;},flushPassive(){passive.splice(0).forEach(fn=>fn());},async flush(){timers.splice(0).filter(timer=>timer.active).forEach(timer=>timer.fn());await settle();},
    render(){at=0;let tree=exports.UnifiedSearch({initialCityId:city.id,initialQuery,initialKind});if(typeof tree.type==='function')tree=tree.type(tree.props);const list=nodes(tree).find(node=>node.type==='FlatList');return{tree,list,rows:list?.props.data.map((item,index)=>list.props.renderItem({item,index}))??[],empty:list?.props.ListEmptyComponent,footer:list?.props.ListFooterComponent};},
    unmount(){cleanups.forEach(fn=>fn?.());timers.forEach(timer=>{timer.active=false;});},
  };
}
const rowControl = view => view.rows.flatMap(nodes).find(node=>node.props?.analyticsId?.startsWith('search.result.'));

test('search route validates entry values and defaults to the current city without changing it',()=>{
  const file=new URL('../src/app/search.tsx',import.meta.url);assert(existsSync(file));
  let params={},writes=0;const exports={},modules={'react/jsx-runtime':{jsx:(type,props,key)=>({type,props,key})},'expo-router':{useLocalSearchParams:()=>params},'@/lib/community-city':{useCommunityCity:()=>({city,setCity(){writes++;}})},'@/lib/mock':{CITIES:[city]},'@/components/unified-search':{UnifiedSearch:'UnifiedSearch'}};
  const code=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;vm.runInNewContext(code,{exports,require:name=>modules[name]??{}});
  let tree=exports.default();assert.equal(tree.props.initialCityId,city.id);assert.equal(tree.props.initialKind,'all');
  params={cityId:'not-a-city',kind:'private',query:'#파스타'};tree=exports.default();assert.equal(tree.props.initialCityId,city.id);assert.equal(tree.props.initialKind,'post');assert.equal(tree.props.initialQuery,'#파스타');assert.equal(writes,0);
});

test('current city is the default; Canada and kind controls are explicit local search changes',async()=>{
  const app=screen();let view=app.render();assert.equal(app.calls.length,0);
  nodes(view.tree).find(node=>node.type==='TextInput').props.onChangeText('Jimoco');app.render();await app.flush();view=app.render();
  assert.equal(app.calls[0].cityId,city.id);assert.equal(app.calls[0].kind,'all');assert.equal(app.calls[0].query,'Jimoco');
  control(view.tree,'search.scope.canada').props.onPress();app.render();await app.flush();view=app.render();assert.equal(app.calls.at(-1).cityId,null);
  control(view.tree,'search.kind.person').props.onPress();app.render();await app.flush();assert.equal(app.calls.at(-1).kind,'person');
  assert.ok(app.feedback.includes('selection'));app.unmount();
});

test('All shows three per group, group more selects that kind, and Canada results include their city',async()=>{
  const many=['business','place','person','post','meetup'].flatMap(kind=>[0,1,2,3].map((n)=>item(kind,`${kind}-${n}`,{cityId:n===0?'toronto':city.id})));
  const app=screen({initialQuery:'지모코',load:async()=>page(many)});app.render();await app.flush();let view=app.render();
  assert.equal(view.rows.flatMap(nodes).filter(node=>node.props?.analyticsId?.startsWith('search.result.')).length,15);
  const more=view.rows.flatMap(nodes).find(node=>node.props?.analyticsId==='search.group.more');more.props.onPress();app.render();await app.flush();assert.equal(app.calls.at(-1).kind,'business');
  view=app.render();control(view.tree,'search.scope.canada').props.onPress();app.render();await app.flush();view=app.render();assert.match(text(view.rows),/토론토/);app.unmount();
});

test('canonical results open existing company, user, post and map routes with exact branch identities',async()=>{
  const examples=[
    [item('business'),'/company/[id]',{id:ids[0]}],
    [item('person'),'/user/[id]',{id:ids[0]}],
    [item('post'),'/post/[id]',{id:ids[0]}],
    [item('post',ids[0],{merchantId:ids[1]}),'/post/[id]',{id:ids[0]}],
    [item('meetup'),'/post/[id]',{id:ids[0]}],
    [item('place','osm:123',{placeId:'osm:123'}),'/map',{cityId:city.id,placeId:'osm:123'}],
    [item('place','osm:124',{placeId:'osm:124',merchantId:ids[1]}),'/company/[id]',{id:ids[1]}],
  ];
  for(const [value,pathname,params]of examples){const app=screen({initialQuery:'지모코',load:async()=>page([value])});app.render();await app.flush();const view=app.render();rowControl(view).props.onPress();
    // Posts and meetups navigate through the zoom link wrapping the row; the row itself pushes nothing.
    if(pathname==='/post/[id]'){const link=view.rows.flatMap(nodes).find(node=>node.type==='PostZoomLink');assert.equal(link.props.id,params.id);assert.equal(app.routes.length,0);app.unmount();continue;}
    assert.equal(view.rows.flatMap(nodes).some(node=>node.type==='PostZoomLink'),false);
    assert.equal(app.routes[0].pathname,pathname);assert.deepEqual(JSON.parse(JSON.stringify(app.routes[0].params)),params);app.unmount();}
});

test('a stale post row cancels the zoom link navigation instead of opening an old result',async()=>{
  const app=screen({initialQuery:'지모코',load:async()=>page([item('post')])});app.render();await app.flush();const view=app.render();
  app.focus(false);app.render();let prevented=false;rowControl(view).props.onPress({preventDefault(){prevented=true;}});
  assert.equal(prevented,true);assert.equal(app.routes.length,0);app.unmount();
});

test('bounded pagination is single-flight; a failed next page keeps results and the same retry offset',async()=>{
  let moreCalls=0;const app=screen({initialQuery:'지모코',initialKind:'business',load:async options=>{if(!options.offset)return page([item()],true,20);moreCalls++;if(moreCalls===1)throw Error('PRIVATE_FAILURE');return page([item('business',ids[1])],false,40);}});
  app.render();await app.flush();let view=app.render();const more=control(view.footer,'search.more');more.props.onPress();more.props.onPress();await settle();view=app.render();assert.equal(moreCalls,1);assert.equal(view.rows.flatMap(nodes).filter(node=>node.props?.analyticsId==='search.result.business').length,1);
  control(view.footer,'search.more').props.onPress();await settle();view=app.render();assert.equal(view.rows.flatMap(nodes).filter(node=>node.props?.analyticsId==='search.result.business').length,2);assert.deepEqual(app.calls.map(call=>call.offset??0),[0,20,20]);assert.doesNotMatch(text(view.footer),/PRIVATE_FAILURE/);app.unmount();
});

test('query, scope and account commits abort stale reads and prevent retained selections before passive cleanup',async()=>{
  const pending=[];const app=screen({initialQuery:'지모코',load:options=>new Promise(resolve=>pending.push({options,resolve}))});app.render();await app.flush();
  pending[0].resolve(page());await settle();let view=app.render();const retained=rowControl(view).props.onPress;
  app.defer(true);control(view.tree,'search.scope.canada').props.onPress();app.render();assert.equal(app.calls[0].signal.aborted,true);retained();assert.equal(app.routes.length,0);
  app.flushPassive();await app.flush();pending[1].resolve(page([item('business',ids[1])]));await settle();view=app.render();const old=rowControl(view).props.onPress;
  app.account('another-account');app.render();old();assert.equal(app.routes.length,0);assert.equal(pending[1].options.signal.aborted,true);app.unmount();
});

test('late read completion, same-account refocus, visibility changes and unmount cannot reopen old results',async()=>{
  let resolve;const app=screen({initialQuery:'first',load:()=>new Promise(done=>{resolve=done;})});let view=app.render();await app.flush();
  app.defer(true);nodes(view.tree).find(node=>node.type==='TextInput').props.onChangeText('second');app.render();resolve(page());await settle();assert.equal(rowControl(app.render()),undefined);app.unmount();
  const ready=screen({initialQuery:'지모코'});ready.render();await ready.flush();view=ready.render();const retained=rowControl(view).props.onPress;ready.defer(true);ready.focus(false);ready.render();ready.focus(true);ready.render();retained();assert.equal(ready.routes.length,0);
  ready.flushPassive();await ready.flush();view=ready.render();const current=rowControl(view).props.onPress;ready.hide(()=>true);ready.render();current();assert.equal(ready.routes.length,0);ready.unmount();current();assert.equal(ready.routes.length,0);
});

test('initial error, empty and loading states stay distinct and retry preserves the query and selected scope',async()=>{
  let reads=0;const app=screen({initialQuery:'Jimoco',load:async()=>{if(reads++===0)throw Error('PRIVATE_BACKEND_ERROR');return page([]);}});
  let view=app.render();assert.ok(nodes(view.empty).some(node=>node.type==='Loader'));
  await app.flush();view=app.render();const state=nodes(view.empty).find(node=>node.type==='StateCard');assert.equal(state.props.kind,'error');assert.doesNotMatch(JSON.stringify(state.props),/PRIVATE_BACKEND_ERROR/);
  state.props.onAction();app.render();await app.flush();view=app.render();assert.equal(nodes(view.empty).find(node=>node.type==='StateCard').props.kind,'empty');
  assert.equal(app.calls.at(-1).query,'Jimoco');assert.equal(app.calls.at(-1).cityId,city.id);app.unmount();
});

test('auth restoration blocks reads, typed hashtag selects posts, and identical names keep distinct branches',async()=>{
  const app=screen({load:async()=>page([item('business',ids[0]),item('business',ids[1],{subtitle:'다른 지점'})])});app.loading(true);let view=app.render();nodes(view.tree).find(node=>node.type==='TextInput').props.onChangeText('#지모코');app.render();await app.flush();assert.equal(app.calls.length,0);
  app.loading(false);app.render();await app.flush();view=app.render();assert.equal(app.calls[0].kind,'post');assert.equal(app.calls[0].query,'지모코');
  control(view.tree,'search.kind.business').props.onPress();app.render();await app.flush();view=app.render();
  const branches=view.rows.flatMap(nodes).filter(node=>node.props?.analyticsId==='search.result.business');assert.equal(branches.length,2);branches[0].props.onPress();branches[1].props.onPress();assert.deepEqual(app.routes.map(route=>route.params.id),ids.slice(0,2));app.unmount();
});

test('retained more and a late next page cannot mutate or reopen a newer query',async()=>{
  let finish;const app=screen({initialQuery:'first',initialKind:'business',load:options=>options.offset?new Promise(resolve=>{finish=resolve;}):Promise.resolve(page([item()],true,20))});
  app.render();await app.flush();let view=app.render();const more=control(view.footer,'search.more').props.onPress;more();
  app.defer(true);nodes(view.tree).find(node=>node.type==='TextInput').props.onChangeText('second');app.render();more();assert.equal(app.calls.length,2);assert.equal(app.calls[1].signal.aborted,true);
  finish(page([item('business',ids[1])],false,40));await settle();view=app.render();assert.equal(rowControl(view),undefined);app.unmount();
});

test('a query or scope committed before passive cleanup prevents an old debounce from starting a read',async()=>{
  const app=screen({initialQuery:'old query'});let view=app.render();app.defer(true);
  control(view.tree,'search.scope.canada').props.onPress();app.render();
  await app.flush();assert.equal(app.calls.length,0,'Layout invalidation blocks an old scheduled request before its passive cleanup');
  app.flushPassive();await app.flush();assert.equal(app.calls.length,1);assert.equal(app.calls[0].cityId,null);
  view=app.render();const select=rowControl(view).props.onPress;app.loading(true);app.render();select();assert.equal(app.routes.length,0,'Auth restoration also invalidates a retained result');app.unmount();
});

test('result type chips sit on one sideways-scrolling line instead of wrapping (QA Q20)',()=>{
  const app=screen();const{tree}=app.render();
  const row=control(tree,'search.kinds');
  assert.equal(row.type,'ScrollView');assert.equal(row.props.horizontal,true);assert.equal(row.props.accessibilityRole,'radiogroup');
  assert.equal(row.props.style.flexGrow,0,'the row keeps its own height beside the result list');
  assert.equal(row.props.contentContainerStyle.flexWrap,undefined);
  assert.deepEqual(nodes(row).filter(node=>node.props?.analyticsId?.startsWith('search.kind.')).map(node=>node.props.analyticsId),['search.kind.all','search.kind.business','search.kind.place','search.kind.person','search.kind.post','search.kind.meetup']);
});

test('rows show what they have: a place photo with its neighbourhood, a person initial, and more only for a full group (QA I-search-02·04)',async()=>{
  const place=item('place','osm:node:9',{placeId:'osm:node:9',title:'Café Lumière',subtitle:'103-42 Sixth Street, Vancouver, BC, Canada'});
  const people=[item('person',ids[1],{title:'포근한수달',subtitle:''}),item('person',ids[2],{title:'하늘',subtitle:''})];
  const app=screen({initialQuery:'카페',load:async()=>page([place,...people])});app.render();await app.flush();const view=app.render();
  const rows=view.rows.flatMap(nodes);
  assert.ok(rows.some(node=>node.type==='CityPlacePhoto'&&node.props.place===catalog[0]),'the catalog photo, not a grey pin');
  assert.match(text(view.rows),/개스타운 · 103-42 Sixth Street/);
  assert.ok(rows.some(node=>node.props?.children==='포'),'a person without a photo gets their first letter');
  assert.equal(rows.filter(node=>node.props?.analyticsId==='search.group.more').length,0,'two people and one place: nothing more to see');
  app.unmount();
});

test('no results offers the wider search as buttons; before typing it shows a search glyph (QA I-search-01·03)',async()=>{
  const app=screen({initialQuery:'없는말',initialKind:'business',load:async()=>page([])});app.render();await app.flush();let view=app.render();
  const state=nodes(view.empty).find(node=>node.type==='StateCard');
  assert.equal(state.props.analyticsId,'search.scope.canada');assert.equal(state.props.actionLabel,'캐나다 전체에서 찾기');
  state.props.onAction();app.render();await app.flush();assert.equal(app.calls.at(-1).cityId,null);
  view=app.render();const kinds=nodes(view.empty).find(node=>node.props?.analyticsId==='search.kind.all');
  assert.equal(nodes(view.empty).find(node=>node.type==='StateCard').props.actionLabel,undefined,'already Canada-wide');
  kinds.props.onPress();app.render();await app.flush();assert.equal(app.calls.at(-1).kind,'all');
  app.unmount();
  const blank=screen();const idle=nodes(blank.render().empty).find(node=>node.type==='StateCard');
  assert.equal(idle.props.kind,'search');assert.doesNotMatch(idle.props.title,/찾고 계세요/);blank.unmount();
});

test('recent searches stay on this phone for each account: saved on search, reopened, removed one at a time or all',async()=>{
  const app=screen();let view=app.render();await settle();view=app.render();
  assert.equal(nodes(view.empty).find(node=>node.type==='StateCard').props.kind,'search','no recent searches yet');
  const input=()=>nodes(app.render().tree).find(node=>node.type==='TextInput');
  input().props.onChangeText('  지모코 ');input().props.onSubmitEditing();
  input().props.onChangeText('#파스타');input().props.onSubmitEditing();
  input().props.onChangeText('지모코');input().props.onSubmitEditing();await settle();
  assert.deepEqual(JSON.parse(app.stored.get('gling.search.recent:viewer')),['지모코','#파스타'],'newest first, no repeats');
  control(app.render().tree,'search.input.clear').props.onPress();view=app.render();
  assert.match(text(view.empty),/최근 검색어/);assert.ok(!nodes(view.empty).some(node=>node.type==='StateCard'));
  nodes(view.empty).find(node=>node.props?.analyticsId==='search.recent.open'&&node.props.accessibilityLabel==='#파스타 검색').props.onPress();
  assert.equal(input().props.value,'#파스타');assert.ok(control(app.render().tree,'search.kind.post').props.selected,'a hashtag opens posts');
  control(app.render().tree,'search.input.clear').props.onPress();view=app.render();
  nodes(view.empty).find(node=>node.props?.accessibilityLabel==='지모코 지우기').props.onPress();await settle();
  assert.deepEqual(JSON.parse(app.stored.get('gling.search.recent:viewer')),['#파스타']);
  app.account('other');app.render();await settle();view=app.render();
  assert.ok(!text(view.empty).includes('#파스타'),'another account on the same phone sees its own list');
  app.account('viewer');app.render();await settle();view=app.render();
  nodes(view.empty).find(node=>node.props?.analyticsId==='search.recent.clear').props.onPress();await settle();view=app.render();
  assert.equal(app.stored.get('gling.search.recent:viewer'),'[]');assert.equal(nodes(view.empty).find(node=>node.type==='StateCard').props.kind,'search');
  assert.deepEqual(recentSearches.parseRecentSearches('{"bad":1}'),[]);assert.deepEqual(recentSearches.parseRecentSearches('not json'),[]);
  assert.equal(recentSearches.addRecentSearch(Array.from({length:10},(_,n)=>`q${n}`),'new').length,10);
  app.unmount();
  });

test('place results narrow by price with the map\'s sheet; places without a price leave and an empty price result clears in one tap (owner 2026-11-13)',async()=>{
  const priced=[item('place','osm:1',{placeId:'osm:1',priceLevel:1}),item('place','osm:2',{placeId:'osm:2',priceLevel:3})];
  const app=screen({initialQuery:'지모코',initialKind:'place',load:async options=>({...page(options.priceLevels?.length?priced.filter(value=>options.priceLevels.includes(value.priceLevel)):[...priced,item('place','osm:3',{placeId:'osm:3'})]),priced:options.kind==='place'})});
  app.render();await app.flush();let view=app.render();
  const chip=()=>nodes(view.tree).find(node=>node.type==='Chip'&&node.props.analyticsId==='search.price');
  const sheet=()=>nodes(view.tree).find(node=>node.type==='PriceSheet');
  assert.equal(chip().props.accessibilityLabel,'가격 필터');
  assert.equal(sheet().props.draft,null);assert.equal(sheet().props.analyticsId,'search.price');
  assert.deepEqual([...app.calls[0].priceLevels],[]);
  assert.match(text(view.rows),/\$ · 오스틴 지점/,'a priced row leads with its price');
  assert.ok(view.rows.flatMap(nodes).some(node=>/가격대/.test(node.props?.accessibilityLabel??'')),'and says it to a screen reader');
  chip().props.onPress();view=app.render();assert.deepEqual([...sheet().props.draft],[]);assert.ok(app.feedback.includes('selection'));
  sheet().props.onDraft([1]);view=app.render();assert.equal(app.calls.length,1,'a draft reads nothing');
  sheet().props.onApply([...sheet().props.draft]);app.render();await app.flush();view=app.render();
  assert.equal(sheet().props.draft,null,'applying closes the sheet');
  assert.deepEqual([...app.calls.at(-1).priceLevels],[1]);
  assert.equal(chip().props.accessibilityLabel,'가격 {0}, 바꾸기');assert.equal(text(chip()).replace(/\s+/g,' ').trim(),'$ ⌄');
  assert.match(text(view.tree),/가격 정보가 있는 곳만 보여요/);
  assert.equal(view.rows.flatMap(nodes).filter(node=>node.props?.analyticsId==='search.result.place').length,1);
  sheet().props.onApply([4]);app.render();await app.flush();view=app.render();
  const empty=nodes(view.empty).find(node=>node.type==='StateCard');
  assert.equal(empty.props.title,'이 가격대에 맞는 곳이 없어요');assert.equal(empty.props.actionLabel,'가격 필터 풀기');
  empty.props.onAction();app.render();await app.flush();view=app.render();
  assert.deepEqual([...app.calls.at(-1).priceLevels],[]);assert.equal(view.rows.flatMap(nodes).filter(node=>node.props?.analyticsId==='search.result.place').length,3);
  sheet().props.onApply([2]);app.render();await app.flush();
  control(app.render().tree,'search.kind.business').props.onPress();app.render();await app.flush();view=app.render();
  assert.equal(app.calls.at(-1).kind,'business');assert.deepEqual([...app.calls.at(-1).priceLevels],[],'other kinds never send a price');
  assert.equal(chip(),undefined,'and show no price chip');app.unmount();
});

test('the price chip stays hidden on 장소 when no matching place has a price',async()=>{
  const app=screen({initialQuery:'지모코',initialKind:'place',load:async()=>({...page([item('place','osm:3',{placeId:'osm:3'})]),priced:false})});
  app.render();await app.flush();const view=app.render();
  assert.equal(nodes(view.tree).find(node=>node.type==='Chip'&&node.props.analyticsId==='search.price'),undefined);app.unmount();
});
