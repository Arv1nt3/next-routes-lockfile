import { describe, expect, it, vi } from "vitest";
import { findSuppressions } from "./suppressions.ts";

vi.setConfig({ testTimeout: 1000 });

const TEST = "src/x.test.ts";

describe("test bindings", () => {
  it.each([
    "import * as vt from 'vitest'; vt.it('case',{retry:1},run)",
    "import * as vt from 'vitest'; vt.it.only('case',run)",
    "import * as vt from 'vitest'; vt.it.skipIf(true)('case',run)",
    "import * as vt from 'vitest'; const {it:example}=vt; example('case',{retry:1},run)",
    "import * as vt from 'vitest'; const alias=vt; const {it:example}=alias; example.only('case',run)",
    "import * as vt from 'vitest'; const example=vt.it; example('case',{retry:1},run)",
    "import * as vt from 'vitest'; vt['test']('case',{retry:1},run)",
    "import * as vt from 'vitest'; vt[key]('case',{retry:1},run)",
    "import * as vt from 'vitest'; const {it:example}=vt; const register=example; register.skipIf(true)('case',run)",
    "const {opts}={opts:{retry:3}}; it('case',opts,run)",
    "const [...cases]=[{retry:3}]; it('case',cases[0],run)",
    "const cases=[{retry:3}]; const [opts]=cases; it('case',opts,run)",
    "const {nested:[{opts:renamed}]}={nested:[{opts:{fails:true}}]}; it('case',renamed,run)",
    "const {opts={retry:3}} = obj; it('case',opts,run)",
    "const {x,...opts}={retry:3}; it('case',opts,run)",
    "const cases=[{}, {retry:3}]; const [,opts]=cases; it('case',opts,run)",
    "const opts={}; opts.retry=3; it('case',opts,run)",
    "const opts={}; opts['retry']=3; it('case',opts,run)",
    "const opts={}; const alias=opts; alias.retry=3; it('case',opts,run)",
    "const opts={}; Object.assign(opts,{retry:2}); it('case',opts,run)",
    "const register=opts=>it('case',opts,run); register({retry:1})",
    "const register=opts=>it('case',opts,run); register({fails:true})",
    "const register=opts=>it('case',opts,run); const alias=register; alias({retry:1})",
    "function register(name,opts){it(name,opts,run)} register('case',{fails:true})",
    "function register({opts}){it('case',opts,run)} register({opts:{fails:true}})",
    "function register(opts={fails:true}){it('case',opts,run)} register()",
    "const register=opts=>it('case',opts,run); const send=data=>register(data); send({retry:3})",
  ])("recognizes %s", (sample) => {
    expect.hasAssertions();

    expect(findSuppressions(TEST, sample)).not.toHaveLength(0);
  });
});

describe("exported options", () => {
  it.each([
    "export function options() {return {retry:3}}",
    "export const defaults = ()=> ({fails:true})",
    "export default function make(){if (ready) return {retry:3}; return {}}",
    "const options=()=>({retry:1}); export {options}",
  ])("recognizes %s", (sample) => {
    expect.hasAssertions();

    expect(findSuppressions("src/x.fixtures.ts", sample)).not.toHaveLength(0);
  });
});

describe("spread and rest options", () => {
  it.each([
    "const args=['case',{retry:1},run] as const; it(...args)",
    "const register=(...args)=>it(...args); register('case',{retry:1},run)",
    "const register=(name,...args)=>it(name,...args); register('case',{retry:1},run)",
    "const opts={retry:3}; export function options(){return opts}",
    "const opts={retry:3}; export const options=()=>({...opts})",
    "const initial={retry:3};const next=initial;export const options=()=>next",
    "const opts={retry:3}; export default ()=>({...opts})",
    "const values=[{}, {retry:3}]; const [head,...tail]=values;it('case',tail[0],run)",
    "const [opts]=getOptions({retry:3}); it('case',opts,run)",
    "it('case', (context)=>context.skip(3))",
    "it('case', (ctx)=>ctx.skip(3))",
    "it('case', (stream)=>stream.skip(3))",
    "it.for([{}])('case', (row,ctx)=>ctx.skip(3))",
  ])("recognizes %s", (sample) => {
    expect.hasAssertions();

    expect(findSuppressions(TEST, sample)).not.toHaveLength(0);
  });
});

describe("unrelated bindings", () => {
  it.each([
    "const {skip,take}=page; expect(skip).toBe(0)",
    "const stream = getStream(); stream.skip(3)",
    "const settings={}; const alias=settings; const unrelated={}; unrelated.retry=3; it('case',alias,run)",
    "const stream=getStream(); function input(stream){return stream.read();} stream.skip(3)",
    "const context = getStream(); context.skip(3)",
    "import * as vt from 'vitest'; vt['test']('case',run)",
    "it('case', (context)=>context.skipCount(1));",
    "export function read(){return;}",
    "const rows=data(); const [opts]=rows; it('case',opts,run)",
    "const pageSize=3; const stream=getStream(); stream.skip(pageSize)",
    "it.each([{skip:1}])('case', ({skip})=>expect(skip).toBe(1))",
    "const rows=[{timeout:3},{retry:1}]; const [opts]=rows; it('case',opts,run)",
    "const settings={}; settings.retry=3; request(settings)",
    "const register=opts=>request(opts); register({retry:1})",
    "import * as vt from 'vitest'; vt.expect(result).toEqual({retry:1})",
    "import * as api from 'example'; api.it('case',{retry:1},run)",
    "const {opts}={opts:{timeout:1},data:{retry:3}}; it('case',opts,run)",
    "const register=opts=>it('case',opts,run); const use=opts=>request(opts); register({timeout:1}); use({retry:3})",
    "it('case', (context)=>expect(result).toEqual({retry:3}))",
    "const callback=()=>({retry:3}); it('case',callback)",
    "const settings={skip:3}; const {skip:count}=settings; expect(count).toBe(3)",
  ])("leaves %s alone", (sample) => {
    expect.hasAssertions();

    expect(findSuppressions(TEST, sample)).toStrictEqual([]);
  });
});
