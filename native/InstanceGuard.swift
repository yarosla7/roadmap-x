import Foundation
import Darwin

// The open descriptor, rather than the file's existence or a PID, owns the profile.
final class InstanceGuard {
    private var descriptor: Int32 = -1
    private var observer: NSObjectProtocol?
    private(set) var ownsProfile = false
    private var notification: Notification.Name!
    private var focus: (() -> Void)?

    func acquire(directory: URL, onFocus: @escaping () -> Void) throws -> Bool {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let lockURL = directory.resolvingSymlinksInPath().appendingPathComponent("instance.lock")
        descriptor = lockURL.path.withCString { Darwin.open($0, O_CREAT | O_RDWR | O_CLOEXEC | O_NOFOLLOW, S_IRUSR | S_IWUSR) }
        guard descriptor >= 0 else { throw NativeStore.error("Не удалось открыть защиту профиля RM X") }
        var status = stat()
        guard fstat(descriptor, &status) == 0, status.st_mode & S_IFMT == S_IFREG, status.st_uid == getuid() else { throw NativeStore.error("Файл защиты профиля RM X недоступен или имеет неверного владельца") }
        notification = Notification.Name("local.rmx.profile.\(getuid()).\(status.st_dev).\(status.st_ino).focus")
        focus = onFocus
        // Listen before taking the lock, so a simultaneous second launch can focus us.
        observer = DistributedNotificationCenter.default().addObserver(forName: notification, object: nil, queue: .main) { [weak self] _ in
            guard let self, self.ownsProfile else { return }
            self.focus?()
        }
        if flock(descriptor, LOCK_EX | LOCK_NB) == 0 { ownsProfile = true; return true }
        guard errno == EWOULDBLOCK else { throw NativeStore.error("Не удалось заблокировать профиль RM X") }
        return false
    }
    func requestFocus() {
        DistributedNotificationCenter.default().postNotificationName(notification, object: nil, userInfo: nil, deliverImmediately: true)
    }
    deinit {
        if let observer { DistributedNotificationCenter.default().removeObserver(observer) }
        if descriptor >= 0 { if ownsProfile { flock(descriptor, LOCK_UN) }; Darwin.close(descriptor) }
        // Do not unlink: another process may already have the same inode open.
    }
}
