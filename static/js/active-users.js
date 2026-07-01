// 실시간 접속자 패널 - 모든 페이지 공통
(function() {
    async function refreshActiveUsers() {
        try {
            const res = await fetch('/api/evaluation/active_users');
            const data = await res.json();
            const list = document.getElementById('activeUsersList');
            if (!list) return;
            if (data.success && data.users.length > 0) {
                list.innerHTML = data.users.map(u =>
                    `<div class="active-user-item"><span class="active-dot"></span>${u}</div>`
                ).join('');
            } else {
                list.innerHTML = '<span class="active-users-empty">접속자 없음</span>';
            }
        } catch (e) {}
    }
    refreshActiveUsers();
    setInterval(refreshActiveUsers, 10000);
})();
