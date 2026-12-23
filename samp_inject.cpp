#include <windows.h>
#include <cstdio>
#include <string>
#include <vector>

static void SetRegSz(const char* name, const std::string& val) {
    HKEY hKey;
    if (RegCreateKeyExA(HKEY_CURRENT_USER, "Software\\SAMP", 0, NULL, 0,
                        KEY_SET_VALUE, NULL, &hKey, NULL) == ERROR_SUCCESS) {
        RegSetValueExA(hKey, name, 0, REG_SZ,
                       reinterpret_cast<const BYTE*>(val.c_str()),
                       static_cast<DWORD>(val.size() + 1));
        RegCloseKey(hKey);
    }
}

int main(int argc, char* argv[]) {
    if (argc < 5) {
        fprintf(stderr, "Usage: samp_inject.exe <gtaDir> <nick> <ip> <port> [password]\n");
        return 1;
    }

    std::string gtaDir = argv[1];
    while (!gtaDir.empty() && (gtaDir.back() == '\\' || gtaDir.back() == '/')) {
        gtaDir.pop_back();
    }

    std::string nick = argv[2];
    std::string ip   = argv[3];
    std::string port = argv[4];
    std::string pass = (argc >= 6) ? argv[5] : "";

    std::string gtaExe  = gtaDir + "\\gta_sa.exe";
    std::string sampDll = gtaDir + "\\samp.dll";

    if (GetFileAttributesA(gtaExe.c_str()) == INVALID_FILE_ATTRIBUTES) {
        fprintf(stderr, "gta_sa.exe tidak ditemukan: %s\n", gtaExe.c_str());
        return 2;
    }
    if (GetFileAttributesA(sampDll.c_str()) == INVALID_FILE_ATTRIBUTES) {
        fprintf(stderr, "samp.dll tidak ditemukan: %s\n", sampDll.c_str());
        return 3;
    }

    // Sinkronkan identitas SA-MP ke Registry
    SetRegSz("PlayerName", nick);
    SetRegSz("gta_sa_exe", gtaExe);

    std::string cmd = "\"" + gtaExe + "\" -c -n " + nick + " -h " + ip + " -p " + port;
    if (!pass.empty()) {
        if (pass.find(' ') != std::string::npos) {
            cmd += " -z \"" + pass + "\"";
        } else {
            cmd += " -z " + pass;
        }
    }

    std::vector<char> cmdBuf(cmd.begin(), cmd.end());
    cmdBuf.push_back('\0');

    STARTUPINFOA si;
    ZeroMemory(&si, sizeof(si));
    si.cb = sizeof(si);

    PROCESS_INFORMATION pi;
    ZeroMemory(&pi, sizeof(pi));

    if (!CreateProcessA(gtaExe.c_str(), cmdBuf.data(), NULL, NULL, FALSE,
                        CREATE_SUSPENDED, NULL, gtaDir.c_str(), &si, &pi)) {
        DWORD err = GetLastError();
        if (err == 740) {
            fprintf(stderr, "Error 740: Matikan 'Run as administrator' di Properties gta_sa.exe, atau jalankan FanLauncher sebagai Admin.\n");
        } else {
            fprintf(stderr, "CreateProcessA gagal (Error %lu).\n", err);
        }
        return 4;
    }

    size_t dllLen = sampDll.size() + 1;
    LPVOID remoteMem = VirtualAllocEx(pi.hProcess, NULL, dllLen,
                                      MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
    if (!remoteMem) {
        fprintf(stderr, "VirtualAllocEx gagal (Error %lu).\n", GetLastError());
        TerminateProcess(pi.hProcess, 1);
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return 5;
    }

    if (!WriteProcessMemory(pi.hProcess, remoteMem, sampDll.c_str(), dllLen, NULL)) {
        fprintf(stderr, "WriteProcessMemory gagal (Error %lu).\n", GetLastError());
        VirtualFreeEx(pi.hProcess, remoteMem, 0, MEM_RELEASE);
        TerminateProcess(pi.hProcess, 1);
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return 6;
    }

    HMODULE hKernel = GetModuleHandleA("kernel32.dll");
    FARPROC loadLib = hKernel ? GetProcAddress(hKernel, "LoadLibraryA") : NULL;
    if (!loadLib) {
        fprintf(stderr, "Gagal mengambil alamat LoadLibraryA.\n");
        VirtualFreeEx(pi.hProcess, remoteMem, 0, MEM_RELEASE);
        TerminateProcess(pi.hProcess, 1);
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return 7;
    }

    HANDLE hThread = CreateRemoteThread(pi.hProcess, NULL, 0,
                                        reinterpret_cast<LPTHREAD_START_ROUTINE>(loadLib),
                                        remoteMem, 0, NULL);
    if (!hThread) {
        fprintf(stderr, "CreateRemoteThread gagal (Error %lu).\n", GetLastError());
        VirtualFreeEx(pi.hProcess, remoteMem, 0, MEM_RELEASE);
        TerminateProcess(pi.hProcess, 1);
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return 8;
    }

    DWORD waitRes = WaitForSingleObject(hThread, 15000);
    DWORD exitCode = 0;
    GetExitCodeThread(hThread, &exitCode);

    CloseHandle(hThread);
    VirtualFreeEx(pi.hProcess, remoteMem, 0, MEM_RELEASE);

    if (waitRes != WAIT_OBJECT_0 || exitCode == 0) {
        fprintf(stderr, "Gagal memuat samp.dll (wait=%lu, module=0x%lX).\n", waitRes, exitCode);
        TerminateProcess(pi.hProcess, 1);
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
        return 9;
    }

    ResumeThread(pi.hThread);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    return 0;
}