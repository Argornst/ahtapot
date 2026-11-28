// Windows API çağrıları (koffi ile). Herhangi bir sebeple yüklenemezse
// uygulama daha yavaş ama çalışan yedek yöntemlere düşer.

type Fn = (...args: unknown[]) => unknown

/** Ekrandaki bir pencere: fiziksel piksel koordinatlarında, üstten alta (z-sırası). */
export interface NativeWindow {
  x: number
  y: number
  width: number
  height: number
  title: string
}

interface NativeApi {
  listWindows(): NativeWindow[]
  foregroundWindow(): unknown
  focusWindow(hwnd: unknown): void
  sendPaste(): void
  clipboardSequence(): number
  isFormatAvailable(name: string): boolean
  readDword(name: string): number | null
  notificationState(): number
  isPrimaryMouseDown(): boolean
  shellDragVisible(): boolean
  keyDown(vk: number): boolean
  foregroundExe(): string
  allowForeground(): void
}

let api: NativeApi | null = null
let loadError: unknown = null

if (process.platform === 'win32') {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = require('koffi')
    const user32 = koffi.load('user32.dll')
    const shell32 = koffi.load('shell32.dll')
    const kernel32 = koffi.load('kernel32.dll')

    const GetClipboardSequenceNumber: Fn = user32.func('uint32_t __stdcall GetClipboardSequenceNumber()')
    const RegisterClipboardFormatW: Fn = user32.func('uint32_t __stdcall RegisterClipboardFormatW(const char16_t *lpszFormat)')
    const IsClipboardFormatAvailable: Fn = user32.func('int __stdcall IsClipboardFormatAvailable(uint32_t format)')
    const GetAsyncKeyState: Fn = user32.func('int16_t __stdcall GetAsyncKeyState(int vKey)')
    const GetSystemMetrics: Fn = user32.func('int __stdcall GetSystemMetrics(int nIndex)')
    const SHQueryUserNotificationState: Fn = shell32.func('long __stdcall SHQueryUserNotificationState(_Out_ int *pquns)')
    const OpenClipboard: Fn = user32.func('int __stdcall OpenClipboard(void *hWndNewOwner)')
    const CloseClipboard: Fn = user32.func('int __stdcall CloseClipboard()')
    const GetClipboardData: Fn = user32.func('void * __stdcall GetClipboardData(uint32_t uFormat)')
    const GlobalLock: Fn = kernel32.func('void * __stdcall GlobalLock(void *hMem)')
    const GlobalUnlock: Fn = kernel32.func('int __stdcall GlobalUnlock(void *hMem)')
    const GlobalSize: Fn = kernel32.func('size_t __stdcall GlobalSize(void *hMem)')

    // Pencere listesi (ekran görüntüsünde pencere seçmek için)
    const dwmapi = koffi.load('dwmapi.dll')
    const RECT = koffi.struct('MANDAL_RECT', { left: 'int32_t', top: 'int32_t', right: 'int32_t', bottom: 'int32_t' })
    const GetTopWindow: Fn = user32.func('void * __stdcall GetTopWindow(void *hWnd)')
    const GetWindow: Fn = user32.func('void * __stdcall GetWindow(void *hWnd, uint32_t uCmd)')
    const IsWindowVisible: Fn = user32.func('int __stdcall IsWindowVisible(void *hWnd)')
    const IsIconic: Fn = user32.func('int __stdcall IsIconic(void *hWnd)')
    const GetWindowLongPtrW: Fn = user32.func('intptr_t __stdcall GetWindowLongPtrW(void *hWnd, int nIndex)')
    const GetWindowRect: Fn = user32.func('GetWindowRect', 'int', ['void *', koffi.out(koffi.pointer(RECT))])
    const GetWindowTextW: Fn = user32.func('int __stdcall GetWindowTextW(void *hWnd, _Out_ uint8_t *lpString, int nMaxCount)')
    const GetClassNameW: Fn = user32.func('int __stdcall GetClassNameW(void *hWnd, _Out_ uint8_t *lpClassName, int nMaxCount)')
    const DwmGetRect: Fn = dwmapi.func('DwmGetWindowAttribute', 'long', ['void *', 'uint32_t', koffi.out(koffi.pointer(RECT)), 'uint32_t'])
    const DwmGetInt: Fn = dwmapi.func('DwmGetWindowAttribute', 'long', ['void *', 'uint32_t', koffi.out(koffi.pointer('int')), 'uint32_t'])

    const FindWindowW: Fn = user32.func('void * __stdcall FindWindowW(const char16_t *lpClassName, const char16_t *lpWindowName)')
    const AllowSetForegroundWindow: Fn = user32.func('int __stdcall AllowSetForegroundWindow(uint32_t dwProcessId)')
    const GetWindowThreadProcessId: Fn = user32.func('uint32 __stdcall GetWindowThreadProcessId(void *hWnd, _Out_ uint32 *lpdwProcessId)')
    const OpenProcess: Fn = kernel32.func('void * __stdcall OpenProcess(uint32 dwDesiredAccess, int bInheritHandle, uint32 dwProcessId)')
    const QueryFullProcessImageNameW: Fn = kernel32.func('int __stdcall QueryFullProcessImageNameW(void *hProcess, uint32 dwFlags, _Out_ uint8 *lpExeName, _Inout_ uint32 *lpdwSize)')
    const CloseHandle: Fn = kernel32.func('int __stdcall CloseHandle(void *hObject)')
    const GetForegroundWindow: Fn = user32.func('void * __stdcall GetForegroundWindow()')
    const SetForegroundWindow: Fn = user32.func('int __stdcall SetForegroundWindow(void *hWnd)')
    const IsWindow: Fn = user32.func('int __stdcall IsWindow(void *hWnd)')
    const keybd_event: Fn = user32.func('void __stdcall keybd_event(uint8_t bVk, uint8_t bScan, uint32_t dwFlags, uintptr_t dwExtraInfo)')
    const VK_CONTROL = 0x11
    const VK_SHIFT = 0x10
    const VK_MENU = 0x12
    const VK_V = 0x56
    const KEYEVENTF_KEYUP = 0x2

    const GW_HWNDNEXT = 2
    const GWL_EXSTYLE = -20
    const WS_EX_TRANSPARENT = 0x20
    const DWMWA_EXTENDED_FRAME_BOUNDS = 9
    const DWMWA_CLOAKED = 14
    const SKIP_CLASSES = new Set(['Progman', 'WorkerW', 'Windows.UI.Core.CoreWindow'])
    const KEEP_UNTITLED = new Set(['Shell_TrayWnd', 'Shell_SecondaryTrayWnd', '#32768'])
    const text16 = (fn: Fn, hwnd: unknown) => {
      const buf = Buffer.alloc(512)
      const n = Number(fn(hwnd, buf, 256))
      return n > 0 ? buf.toString('utf16le', 0, n * 2) : ''
    }

    const formatIds = new Map<string, number>()
    const SM_SWAPBUTTON = 23
    const VK_LBUTTON = 0x01
    const VK_RBUTTON = 0x02

    const formatId = (name: string) => {
      let id = formatIds.get(name)
      if (id === undefined) {
        id = Number(RegisterClipboardFormatW(name))
        formatIds.set(name, id)
      }
      return id
    }

    api = {
      foregroundWindow: () => GetForegroundWindow(),
      focusWindow(hwnd) {
        if (hwnd && Number(IsWindow(hwnd))) SetForegroundWindow(hwnd)
      },
      sendPaste() {
        // Kullanıcı hâlâ Shift/Alt basılı tutuyorsa yapıştırma bozulmasın diye önce bırak.
        keybd_event(VK_SHIFT, 0, KEYEVENTF_KEYUP, 0)
        keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0)
        keybd_event(VK_CONTROL, 0, 0, 0)
        keybd_event(VK_V, 0, 0, 0)
        keybd_event(VK_V, 0, KEYEVENTF_KEYUP, 0)
        keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)
      },
      listWindows() {
        const list: NativeWindow[] = []
        let hwnd = GetTopWindow(null)
        for (let guard = 0; hwnd && guard < 2000 && list.length < 300; guard++) {
          const current = hwnd
          hwnd = GetWindow(current, GW_HWNDNEXT)
          if (!Number(IsWindowVisible(current)) || Number(IsIconic(current))) continue
          const exStyle = Number(GetWindowLongPtrW(current, GWL_EXSTYLE))
          if (exStyle & WS_EX_TRANSPARENT) continue
          const cloaked = [0]
          if (Number(DwmGetInt(current, DWMWA_CLOAKED, cloaked, 4)) === 0 && cloaked[0]) continue
          const cls = text16(GetClassNameW, current)
          if (SKIP_CLASSES.has(cls)) continue
          const title = text16(GetWindowTextW, current)
          if (!title && !KEEP_UNTITLED.has(cls)) continue
          // DWM sınırları, Windows 10/11'deki görünmez kenarlıkları hariç tutar.
          const r: { left: number; top: number; right: number; bottom: number } = { left: 0, top: 0, right: 0, bottom: 0 }
          if (Number(DwmGetRect(current, DWMWA_EXTENDED_FRAME_BOUNDS, r, 16)) !== 0) {
            if (!Number(GetWindowRect(current, r))) continue
          }
          const width = r.right - r.left
          const height = r.bottom - r.top
          if (width < 30 || height < 30) continue
          list.push({ x: r.left, y: r.top, width, height, title })
        }
        return list
      },
      clipboardSequence: () => Number(GetClipboardSequenceNumber()),
      isFormatAvailable(name) {
        const id = formatId(name)
        return id !== 0 && Number(IsClipboardFormatAvailable(id)) !== 0
      },
      readDword(name) {
        const id = formatId(name)
        if (!id || !Number(IsClipboardFormatAvailable(id))) return null
        if (!Number(OpenClipboard(null))) return null
        try {
          const h = GetClipboardData(id)
          if (!h) return null
          const p = GlobalLock(h)
          if (!p) return null
          try {
            if (Number(GlobalSize(h)) < 4) return null
            return Number(koffi.decode(p, 'uint32_t'))
          } finally {
            GlobalUnlock(h)
          }
        } finally {
          CloseClipboard()
        }
      },
      notificationState() {
        const out = [0]
        const hr = Number(SHQueryUserNotificationState(out))
        return hr === 0 ? Number(out[0]) : 5
      },
      shellDragVisible() {
        // Gezgin (ve kabuğun sürükle-bırak yardımcısını kullanan her uygulama) dosya sürüklerken
        // "SysDragImage" sınıfında bir sürükleme görüntüsü penceresi açar.
        const h = FindWindowW('SysDragImage', null)
        return !!h && !!IsWindowVisible(h)
      },
      allowForeground() {
        // ASFW_ANY: çalışan Ahtapot penceresini öne getirebilsin (Gezgin'den açılan ikinci örnek bu hakkı devreder)
        AllowSetForegroundWindow(0xffffffff)
      },
      foregroundExe() {
        const hwnd = GetForegroundWindow()
        if (!hwnd) return ''
        const pid = [0]
        GetWindowThreadProcessId(hwnd, pid)
        if (!pid[0]) return ''
        const h = OpenProcess(0x1000, 0, pid[0])
        if (!h) return ''
        try {
          const buf = Buffer.alloc(1040)
          const size = [520]
          if (!QueryFullProcessImageNameW(h, 0, buf, size)) return ''
          const full = buf.toString('utf16le', 0, size[0] * 2)
          return full.split('\\').pop()?.toLowerCase() ?? ''
        } finally {
          CloseHandle(h)
        }
      },
      keyDown(vk: number) {
        return (Number(GetAsyncKeyState(vk)) & 0x8000) !== 0
      },
      isPrimaryMouseDown() {
        // Sol elini kullananlar için fare tuşları yer değiştirmiş olabilir.
        const vk = Number(GetSystemMetrics(SM_SWAPBUTTON)) ? VK_RBUTTON : VK_LBUTTON
        return (Number(GetAsyncKeyState(vk)) & 0x8000) !== 0
      },
    }
  } catch (err) {
    loadError = err
    console.warn('Windows API yüklenemedi, yedek yönteme geçiliyor:', err)
  }
}

export const native = {
  available: () => api !== null,
  error: () => loadError,

  /** Şu an öndeki pencere (ip açılmadan önce hatırlamak için). */
  foregroundWindow(): unknown {
    try {
      return api ? api.foregroundWindow() : null
    } catch {
      return null
    }
  },

  focusWindow(hwnd: unknown) {
    try {
      if (api && hwnd) api.focusWindow(hwnd)
    } catch {
      /* yoksay */
    }
  },

  /** Öndeki uygulamaya Ctrl+V gönderir. */
  sendPaste(): boolean {
    try {
      if (!api) return false
      api.sendPaste()
      return true
    } catch {
      return false
    }
  },

  /** Görünür üst düzey pencereler (fiziksel piksel, üstteki önce). Windows dışında boş. */
  listWindows(): NativeWindow[] {
    try {
      return api ? api.listWindows() : []
    } catch (err) {
      console.warn('Pencereler listelenemedi', err)
      return []
    }
  },

  /** Pano her değiştiğinde artan sayı. Yoksa null. */
  clipboardSequence(): number | null {
    try {
      return api ? api.clipboardSequence() : null
    } catch {
      return null
    }
  },

  /** Panodaki özel bir biçimin 4 baytlık (DWORD) değerini okur. Yoksa null. */
  readClipboardDword(name: string): number | null {
    try {
      return api ? api.readDword(name) : null
    } catch {
      return null
    }
  },

  /** Panoda belirtilen özel biçim var mı? (Parola yöneticilerinin işaretleri için.) */
  hasClipboardFormat(name: string): boolean {
    try {
      return api ? api.isFormatAvailable(name) : false
    } catch {
      return false
    }
  },

  /**
   * Tam ekran bir uygulama, sunum modu ya da kilit ekranı açık mı?
   * SHQueryUserNotificationState: 1 = kilitli/ekran koruyucu, 2 = tam ekran uygulama,
   * 3 = tam ekran Direct3D (oyun), 4 = sunum modu.
   */
  isBusyFullscreen(): boolean {
    try {
      if (!api) return false
      const s = api.notificationState()
      return s === 1 || s === 2 || s === 3 || s === 4
    } catch {
      return false
    }
  },

  /** Birincil fare tuşu basılı mı? (Pencere sürüklerken ip inmesin diye.) */
  isMouseDown(): boolean {
    try {
      return api ? api.isPrimaryMouseDown() : false
    } catch {
      return false
    }
  },

  /** Gezgin'den bir dosya sürükleniyor mu? (kabuğun sürükleme görüntüsü görünür mü) */
  isShellDragging(): boolean {
    try {
      return api ? api.shellDragVisible() : false
    } catch {
      return false
    }
  },

  /** Değiştirici tuşların durumu */
  modifiers(): { shift: boolean; ctrl: boolean; alt: boolean } {
    try {
      if (!api) return { shift: false, ctrl: false, alt: false }
      return { shift: api.keyDown(0x10), ctrl: api.keyDown(0x11), alt: api.keyDown(0x12) }
    } catch {
      return { shift: false, ctrl: false, alt: false }
    }
  },

  /** Öndeki pencerenin program adı (ör. "photoshop.exe") */
  foregroundExe(): string {
    try {
      return api ? api.foregroundExe() : ''
    } catch {
      return ''
    }
  },

  /** Kullanıcının başlattığı bu sürecin öne çıkma hakkını diğer Ahtapot sürecine devreder. */
  allowForeground() {
    try {
      api?.allowForeground()
    } catch {
      /* yoksay */
    }
  },
}
