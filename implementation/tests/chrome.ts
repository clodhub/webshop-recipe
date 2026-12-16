// Chrome without a window, for the end-to-end tests that need a browser. It is driven through its DevTools protocol on a pipe: it
// reads commands on descriptor 3 and writes replies and events on descriptor 4, each message JSON ended by a NUL byte. Its
// profile is a folder of its own, removed on close. CHROME names the program; otherwise the usual places are tried.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';

const PLACES = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const FLAGS = ['--headless', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
  '--disable-component-update', '--disable-sync', '--use-mock-keychain', '--password-store=basic', '--mute-audio'];

export function chromeProgram(): string | null {
  const named = process.env.CHROME?.trim();
  if (named) return existsSync(named) ? named : null;
  return PLACES.find((place) => existsSync(place)) ?? null;
}

type Params = Record<string, unknown>;
type Message = { id?: number; method?: string; params?: Params; result?: Params; error?: { message?: string }; sessionId?: string };
type Waiter = { method: string; resolve: (result: Params) => void; reject: (error: Error) => void };

export class Chrome {
  readonly events: Message[] = [];
  #process: ChildProcess;
  #input: Writable;
  #profile: string;
  #last = 0;
  #buffer = '';
  #waiting = new Map<number, Waiter>();
  #listeners = new Set<() => void>();
  #ended: Error | null = null;

  constructor(program: string) {
    this.#profile = mkdtempSync(join(tmpdir(), 'shop-chrome-'));
    this.#process = spawn(program, [...FLAGS, `--user-data-dir=${this.#profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    this.#input = this.#process.stdio[3] as Writable;
    const output = this.#process.stdio[4] as Readable;
    output.setEncoding('utf8');
    output.on('data', (chunk: string) => this.#receive(chunk));
    this.#input.on('error', (error: Error) => this.#end(error));
    this.#process.on('error', (error) => this.#end(error));
    this.#process.on('exit', () => this.#end(new Error('Chrome has closed')));
  }

  #receive(chunk: string): void {
    this.#buffer += chunk;
    for (let end = this.#buffer.indexOf('\0'); end >= 0; end = this.#buffer.indexOf('\0')) {
      const message = JSON.parse(this.#buffer.slice(0, end)) as Message;
      this.#buffer = this.#buffer.slice(end + 1);
      if (message.id === undefined) {
        this.events.push(message);
        for (const listener of [...this.#listeners]) listener();
        continue;
      }
      const waiter = this.#waiting.get(message.id);
      this.#waiting.delete(message.id);
      if (!waiter) continue;
      if (message.error) waiter.reject(new Error(`Chrome: ${waiter.method}: ${message.error.message ?? 'refused'}`));
      else waiter.resolve(message.result ?? {});
    }
  }

  #end(error: Error): void {
    this.#ended ??= error;
    for (const waiter of this.#waiting.values()) waiter.reject(error);
    this.#waiting.clear();
  }

  send(method: string, params: Params = {}, sessionId?: string, timeout = 30_000): Promise<Params> {
    if (this.#ended) return Promise.reject(this.#ended);
    const id = ++this.#last;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        reject(new Error(`Chrome: no answer to ${method} in ${timeout / 1000} seconds`));
      }, timeout);
      this.#waiting.set(id, {
        method,
        resolve: (result) => { clearTimeout(timer); resolve(result); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
      this.#input.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
    });
  }

  // The first event `method` of the session that `matches`, among those received and those still to come; it is taken from events.
  event(method: string, sessionId: string, matches: (params: Params) => boolean, timeout = 30_000): Promise<Params> {
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const look = (): boolean => {
        const index = this.events.findIndex((item) => item.method === method && item.sessionId === sessionId && matches(item.params ?? {}));
        if (index < 0) return false;
        const [found] = this.events.splice(index, 1);
        clearTimeout(timer);
        this.#listeners.delete(look);
        resolve(found.params ?? {});
        return true;
      };
      if (look()) return;
      timer = setTimeout(() => {
        this.#listeners.delete(look);
        reject(new Error(`Chrome: no ${method} in ${timeout / 1000} seconds`));
      }, timeout);
      this.#listeners.add(look);
    });
  }

  async close(): Promise<void> {
    if (!this.#ended) await this.send('Browser.close', {}, undefined, 10_000).catch(() => undefined);
    if (this.#process.exitCode === null && this.#process.signalCode === null) {
      const exited = new Promise((resolve) => this.#process.once('exit', resolve));
      const timer = setTimeout(() => this.#process.kill('SIGKILL'), 10_000);
      await exited;
      clearTimeout(timer);
    }
    rmSync(this.#profile, { recursive: true, force: true });
  }
}

// A page in a browser context of its own (its own cookies), at the shop's address.
export class Tab {
  readonly chrome: Chrome;
  readonly base: string;
  readonly context: string;
  readonly session: string;

  constructor(chrome: Chrome, base: string, context: string, session: string) {
    this.chrome = chrome;
    this.base = base;
    this.context = context;
    this.session = session;
  }

  static async open(chrome: Chrome, base: string, cookies: Array<{ name: string; value: string }> = []): Promise<Tab> {
    const context = String((await chrome.send('Target.createBrowserContext')).browserContextId);
    const target = String((await chrome.send('Target.createTarget', { url: 'about:blank', browserContextId: context })).targetId);
    const session = String((await chrome.send('Target.attachToTarget', { targetId: target, flatten: true })).sessionId);
    const tab = new Tab(chrome, base, context, session);
    await tab.send('Page.enable');
    await tab.send('Page.setLifecycleEventsEnabled', { enabled: true });
    await tab.send('Network.enable');
    if (cookies.length) await tab.send('Network.setCookies', { cookies: cookies.map((cookie) => ({ ...cookie, url: `${base}/` })) });
    return tab;
  }

  send(method: string, params: Params = {}): Promise<Params> {
    return this.chrome.send(method, params, this.session);
  }

  // Opens a page of the shop and waits for its load; returns its status.
  async go(path: string): Promise<number> {
    const navigation = await this.send('Page.navigate', { url: this.base + path });
    if (navigation.errorText) throw new Error(`${path}: ${String(navigation.errorText)}`);
    await this.chrome.event('Page.lifecycleEvent', this.session, (params) => params.name === 'load' && params.loaderId === navigation.loaderId);
    return this.evaluate<number>("performance.getEntriesByType('navigation')[0].responseStatus");
  }

  async evaluate<T>(expression: string): Promise<T> {
    const reply = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    const details = reply.exceptionDetails as { text?: string; exception?: { description?: string } } | undefined;
    if (details) throw new Error(`in the page: ${details.exception?.description ?? details.text}`);
    return (reply.result as { value?: T }).value as T;
  }

  async until(condition: string, what: string, timeout = 20_000): Promise<void> {
    const deadline = Date.now() + timeout;
    while (!(await this.evaluate<boolean>(`Boolean(${condition})`))) {
      if (Date.now() > deadline) throw new Error(`${what}: not there after ${timeout / 1000} seconds`);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  // Text typed into the focused control, as a keyboard's input arrives.
  async type(text: string): Promise<void> {
    await this.send('Input.insertText', { text });
  }

  async pressEnter(): Promise<void> {
    const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', ...key, text: '\r' });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  }

  // How many requests the page has sent to an address containing `part`, with the method when one is given.
  requests(part: string, method?: string): number {
    return this.chrome.events.filter((item) => {
      const request = item.params?.request as { url?: string; method?: string } | undefined;
      return item.method === 'Network.requestWillBeSent' && item.sessionId === this.session && String(request?.url ?? '').includes(part) &&
        (method === undefined || request?.method === method);
    }).length;
  }

  // Headers sent with every request of the page, such as the client address a proxy writes.
  async headers(values: Record<string, string>): Promise<void> {
    await this.send('Network.setExtraHTTPHeaders', { headers: values });
  }

  // Holds each request to an address matching `pattern` (* stands for any characters) until it is released, failed or
  // answered here, until stopHolding.
  async hold(pattern: string): Promise<void> {
    await this.send('Fetch.enable', { patterns: [{ urlPattern: pattern, requestStage: 'Request' }] });
  }

  async stopHolding(): Promise<void> {
    await this.send('Fetch.disable');
  }

  // The next held request: its id, method and address.
  async held(timeout = 20_000): Promise<{ id: string; method: string; url: string }> {
    const params = await this.chrome.event('Fetch.requestPaused', this.session, () => true, timeout);
    const request = params.request as { method: string; url: string };
    return { id: String(params.requestId), method: request.method, url: request.url };
  }

  async release(id: string): Promise<void> {
    await this.send('Fetch.continueRequest', { requestId: id });
  }

  // Fails a held request as a lost connection does.
  async fail(id: string): Promise<void> {
    await this.send('Fetch.failRequest', { requestId: id, errorReason: 'Failed' });
  }

  // Answers a held request here with JSON, as the shop would.
  async answer(id: string, status: number, body: unknown): Promise<void> {
    await this.send('Fetch.fulfillRequest', {
      requestId: id, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
      body: Buffer.from(JSON.stringify(body)).toString('base64'),
    });
  }

  async close(): Promise<void> {
    await this.chrome.send('Target.disposeBrowserContext', { browserContextId: this.context });
    for (let index = this.chrome.events.length - 1; index >= 0; index--) {
      if (this.chrome.events[index].sessionId === this.session) this.chrome.events.splice(index, 1);
    }
  }
}
