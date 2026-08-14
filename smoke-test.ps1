# 全链路 smoke test：注册→审核→发布→匹配→派单→接单→状态流转→结算→上线加固（阶段三：匹配v2/派单抢单/三方看板；阶段四：限流/健康/脱敏/审计/分页/恢复上架/孤儿清理）
# 注意：段 0 会重置数据库并以后端测试派单参数重启后端（保证派单 Top-1 确定性），
#       请勿在 smoke 运行期间手动操作 dev.db / 3000 端口。
$ErrorActionPreference = 'Stop'
$base = 'http://localhost:3000/api/v1'
$pass = 0; $fail = 0

function PostJson($path, $body, $token) {
    $headers = @{}
    if ($token) { $headers['Authorization'] = "Bearer $token" }
    # PS 5.1 默认按 ISO-8859-1 编码 body 会丢中文，显式转 UTF-8 字节
    $json = $body | ConvertTo-Json -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    return Invoke-RestMethod -Uri "$base$path" -Method Post -ContentType 'application/json; charset=utf-8' -Headers $headers -Body $bytes -TimeoutSec 15
}
function GetJson($path, $token) {
    $headers = @{}
    if ($token) { $headers['Authorization'] = "Bearer $token" }
    return Invoke-RestMethod -Uri "$base$path" -Method Get -Headers $headers -TimeoutSec 15
}
function PutJson($path, $body, $token) {
    $headers = @{}
    if ($token) { $headers['Authorization'] = "Bearer $token" }
    $json = $body | ConvertTo-Json -Compress
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    return Invoke-RestMethod -Uri "$base$path" -Method Put -ContentType 'application/json; charset=utf-8' -Headers $headers -Body $bytes -TimeoutSec 15
}
function DeleteJson($path, $token) {
    $headers = @{}
    if ($token) { $headers['Authorization'] = "Bearer $token" }
    return Invoke-RestMethod -Uri "$base$path" -Method Delete -Headers $headers -TimeoutSec 15
}
function UploadFile($token) {
    # PS 5.1 无 Invoke-RestMethod -Form，用 HttpClient 构造 multipart；1x1 PNG 用 base64 内联，无需临时文件
    Add-Type -AssemblyName System.Net.Http
    $pngBytes = [Convert]::FromBase64String('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==')
    $client = New-Object System.Net.Http.HttpClient
    try {
        $content = [System.Net.Http.MultipartFormDataContent]::new()
        $fileContent = [System.Net.Http.ByteArrayContent]::new($pngBytes)
        $fileContent.Headers.ContentType = [System.Net.Http.Headers.MediaTypeHeaderValue]::Parse('image/png')
        $content.Add($fileContent, 'file', 'test.png')
        if ($token) {
            $client.DefaultRequestHeaders.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::Parse("Bearer $token")
        }
        $resp = $client.PostAsync("$base/uploads", $content).Result
        $body = $resp.Content.ReadAsStringAsync().Result
        if ($resp.IsSuccessStatusCode) { return (ConvertFrom-Json $body) }
        return @{ HttpStatus = [int]$resp.StatusCode; Body = $body }
    } finally {
        $client.Dispose()
    }
}
function Check($name, $cond) {
    if ($cond) { $script:pass++; Write-Output "PASS  $name" }
    else { $script:fail++; Write-Output "FAIL  $name" }
}
function ExpectHttp($name, $expectedStatus, $scriptBlock) {
    try {
        & $scriptBlock | Out-Null
        $script:fail++; Write-Output "FAIL  $name (未按预期报错)"
    } catch {
        $status = [int]$_.Exception.Response.StatusCode
        if ($status -eq $expectedStatus) { $script:pass++; Write-Output "PASS  $name (HTTP $status)" }
        else { $script:fail++; Write-Output "FAIL  $name (期望 $expectedStatus, 实际 $status)" }
    }
}

Write-Output '=== 0. 环境准备（阶段三：测试派单参数 + 干净数据库）==='
# 测试参数：Top-1 派单 / 派单超时 1 分钟 / 超时扫描 15 秒（子进程继承 env）
$env:DISPATCH_TOP_N = '1'
$env:DISPATCH_TIMEOUT_MINUTES = '1'
$env:DISPATCH_SCAN_SECONDS = '15'
# 阶段四：限流参数——登录/注册 1h 窗口配额 10（段 17 精确计算），全局 1000/min 防 ~200 请求误触
$env:THROTTLE_TTL_SECONDS = '60'
$env:THROTTLE_LIMIT = '1000'
$env:AUTH_THROTTLE_LIMIT = '10'
$env:AUTH_THROTTLE_TTL_MS = '3600000'
$backendDir = Join-Path $PSScriptRoot 'backend'
# 停止占用 3000 端口的旧后端
try {
    $listeners = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction Stop
    $listeners | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object {
        Stop-Process -Id $_ -Force -Confirm:$false -ErrorAction SilentlyContinue
    }
    Start-Sleep -Seconds 1
} catch { }
# 重置数据库：历史运行的电工/工单会干扰派单 Top-1 与统计断言，删库重放保证可重复
Push-Location $backendDir
Remove-Item 'prisma\dev.db' -Force -ErrorAction SilentlyContinue
Remove-Item 'prisma\dev.db-journal' -Force -ErrorAction SilentlyContinue
npx prisma migrate deploy | Out-Null
npm run seed | Out-Null
# 以后端测试参数启动（build 产物 dist/main）
Start-Process -FilePath 'node' -ArgumentList 'dist/main' -WorkingDirectory $backendDir -WindowStyle Hidden
Pop-Location
# 等待后端就绪（任意 HTTP 响应 = 已就绪；最多 60 秒）
$ready = $false
for ($i = 0; $i -lt 60; $i++) {
    try {
        Invoke-WebRequest -Uri "$base/users/me" -UseBasicParsing -TimeoutSec 3 | Out-Null
        $ready = $true
    } catch {
        if ($_.Exception.Response) { $ready = $true }
    }
    if ($ready) { break }
    Start-Sleep -Seconds 1
}
if (-not $ready) { Write-Output 'FAIL  后端启动失败（请先 cd backend && npm run build）'; exit 1 }
Check '后端就绪' $ready

Write-Output '=== 1. 注册与登录 ==='
# 每次运行生成随机手机号，保证测试可重复执行
$phoneC = '139' + (Get-Random -Minimum 10000000 -Maximum 99999999)
$phoneE = '139' + (Get-Random -Minimum 10000000 -Maximum 99999999)
$customer = PostJson '/auth/register' @{ phone=$phoneC; password='Passw0rd123'; name='测试物业张经理'; role='CUSTOMER' } $null
Check '需求方注册返回 token' ($customer.accessToken -ne $null)

$electrician = PostJson '/auth/register' @{ phone=$phoneE; password='Passw0rd123'; name='测试电工李师傅'; role='ELECTRICIAN' } $null
Check '电工注册返回 token' ($electrician.accessToken -ne $null)

$admin = PostJson '/auth/login' @{ phone='13800000000'; password='Admin@123456' } $null
Check '管理员登录' ($admin.accessToken -ne $null)
Check '管理员角色正确' ($admin.user.role -eq 'ADMIN')

ExpectHttp '无 token 访问受保护接口返回 401' 401 { GetJson '/users/me' $null }
ExpectHttp '需求方访问管理接口返回 403' 403 { GetJson '/admin/electricians/pending' $customer.accessToken }

Write-Output '=== 2. 电工资质审核 ==='
$profile = PutJson '/users/me/electrician-profile' @{ certNo='EP-2026-0001'; certType='CHARGING_PILE'; certPhoto='http://example.com/cert.jpg'; skills='充电桩维修,急修,故障诊断'; lat=22.543; lng=114.058 } $electrician.accessToken
Check '电工提交资质档案(PENDING)' ($profile.status -eq 'PENDING')

$pending = (GetJson '/admin/electricians/pending' $admin.accessToken).list
Check '管理员可见待审核档案' ($pending.Count -ge 1)

$approved = PostJson "/admin/electricians/$($profile.id)/approve" @{} $admin.accessToken
Check '审核通过(APPROVED)' ($approved.status -eq 'APPROVED')

Write-Output '=== 3. 需求发布 ==='
$demand = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='园区充电桩故障'; description='3号充电桩无法充电，屏幕报错'; address='深圳市南山区科技园'; lat=22.547; lng=114.085; budget=500; deadline='2026-08-15' } $customer.accessToken
Check '需求发布成功(OPEN)' ($demand.status -eq 'OPEN')

$list = GetJson '/demands?deviceType=CHARGING_PILE' $customer.accessToken
Check '需求大厅可见新需求' ($list.Count -ge 1)

Write-Output '=== 4. 智能匹配 ==='
$match = GetJson "/demands/$($demand.id)/match" $customer.accessToken
$myCandidate = $match.candidates | Where-Object { $_.electricianId -eq $electrician.user.id } | Select-Object -First 1
Check '匹配到候选电工' ($match.candidateCount -ge 1)
Check '本轮电工在候选列表中' ($myCandidate -ne $null)
Check '距离计算合理(约2.8km)' ($myCandidate -ne $null -and [math]::Abs($myCandidate.distanceKm - 2.8) -lt 0.5)
Check '技能标签返回' ($myCandidate -ne $null -and $myCandidate.skills -like '*充电桩*')

Write-Output '=== 5. 接单与状态机 ==='
$order = PostJson "/orders/$($demand.id)/accept" @{} $electrician.accessToken
Check '电工接单成功(ACCEPTED)' ($order.status -eq 'ACCEPTED')

ExpectHttp '重复接单被拒绝 400' 400 { PostJson "/orders/$($demand.id)/accept" @{} $electrician.accessToken }
ExpectHttp '非法状态跳转被拒绝 400' 400 { PostJson "/orders/$($order.id)/status" @{ status='COMPLETED' } $electrician.accessToken }

$s1 = PostJson "/orders/$($order.id)/status" @{ status='ON_SITE' } $electrician.accessToken
$s2 = PostJson "/orders/$($order.id)/status" @{ status='REPAIRING' } $electrician.accessToken
$s3 = PostJson "/orders/$($order.id)/status" @{ status='AWAITING_ACCEPTANCE' } $electrician.accessToken
Check '状态流转 ON_SITE→REPAIRING→AWAITING_ACCEPTANCE' ($s3.status -eq 'AWAITING_ACCEPTANCE')

$s4 = PostJson "/orders/$($order.id)/status" @{ status='COMPLETED' } $customer.accessToken
Check '需求方验收完成(COMPLETED)' ($s4.status -eq 'COMPLETED')

$detail = GetJson "/demands/$($demand.id)" $customer.accessToken
Check '需求状态同步为 COMPLETED' ($detail.status -eq 'COMPLETED')

Write-Output '=== 6. 结算与工单查询 ==='
$mineC = GetJson '/orders/mine' $customer.accessToken
Check '需求方看到自己的工单' ($mineC.Count -ge 1)
$mineE = GetJson '/orders/mine' $electrician.accessToken
Check '电工看到接的工单' ($mineE.Count -ge 1)

Write-Output '=== 7. 文件上传与静态服务 ==='
$noAuthUpload = UploadFile $null
Check '无 token 上传返回 401' ($noAuthUpload.HttpStatus -eq 401)
$upload = UploadFile $customer.accessToken
Check '带 token 上传图片返回 URL' ($upload.url -like '/uploads/*.png')
$static = Invoke-WebRequest -Uri "http://localhost:3000$($upload.url)" -UseBasicParsing -TimeoutSec 15
Check '静态访问上传文件 200' ($static.StatusCode -eq 200)

Write-Output '=== 8. 需求编辑 ==='
$d2 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='编辑测试-充电桩故障'; description='原始描述'; address='杭州市余杭区'; lat=30.27; lng=120.15 } $customer.accessToken
Check '创建待编辑需求(OPEN)' ($d2.status -eq 'OPEN')

$updated = PutJson "/demands/$($d2.id)" @{ title='编辑测试-已改标题'; photos=$upload.url } $customer.accessToken
Check '本人编辑成功且仍 OPEN' ($updated.status -eq 'OPEN' -and $updated.title -eq '编辑测试-已改标题')
Check '照片字段已保存' ($updated.photos -eq $upload.url)

ExpectHttp '非发布者编辑 403' 403 { PutJson "/demands/$($d2.id)" @{ title='篡改' } $electrician.accessToken }

$o2 = PostJson "/orders/$($d2.id)/accept" @{} $electrician.accessToken
Check '电工接单编辑测试需求' ($o2.status -eq 'ACCEPTED')
ExpectHttp '接单后编辑被拒 400' 400 { PutJson "/demands/$($d2.id)" @{ title='改' } $customer.accessToken }

Write-Output '=== 9. 管理后台 ==='
$d3 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='下架测试需求'; description='将被下架'; address='深圳市南山区'; lat=22.54; lng=114.06 } $customer.accessToken
Check '创建待下架需求' ($d3.status -eq 'OPEN')

$adminDemands = (GetJson '/admin/demands?status=OPEN' $admin.accessToken).list
Check '管理端需求列表含新需求' (($adminDemands | Where-Object { $_.id -eq $d3.id }) -ne $null)

$offlined = PostJson "/admin/demands/$($d3.id)/offline" @{} $admin.accessToken
Check '下架成功(OFFLINE)' ($offlined.status -eq 'OFFLINE')

$listAfter = GetJson '/demands?deviceType=CHARGING_PILE' $customer.accessToken
Check '下架后大厅不再展示' (($listAfter | Where-Object { $_.id -eq $d3.id }) -eq $null)

$adminOrders = (GetJson '/admin/orders' $admin.accessToken).list
Check '管理端工单列表非空' ($adminOrders.Count -ge 1)

$stats = GetJson '/admin/stats' $admin.accessToken
Check '看板统计数字正确' ($stats.users -ge 3 -and $stats.orders.total -ge 2 -and $stats.demands.total -ge 3)

ExpectHttp '重复下架非 OPEN 需求 400' 400 { PostJson "/admin/demands/$($d3.id)/offline" @{} $admin.accessToken }

Write-Output '=== 10. 地理编码降级 ==='
try {
    $geoBody = @{ address='深圳市南山区科技园' } | ConvertTo-Json -Compress
    $geoBytes = [System.Text.Encoding]::UTF8.GetBytes($geoBody)
    $geoHeaders = @{ Authorization = "Bearer $($customer.accessToken)" }
    $geo = Invoke-RestMethod -Uri "$base/lbs/geocode" -Method Post -ContentType 'application/json; charset=utf-8' -Headers $geoHeaders -Body $geoBytes -TimeoutSec 15
    Check '地理编码解析成功(已配置Key)' ($geo.lat -ne $null -and $geo.lng -ne $null)
} catch {
    $geoStatus = 0
    if ($_.Exception.Response) { $geoStatus = [int]$_.Exception.Response.StatusCode }
    Check '未配置Key时优雅降级 503' ($geoStatus -eq 503)
}

Write-Output '=== 11. 支付结算 ==='
$settleC = GetJson '/settlements/mine' $customer.accessToken
$bill1 = $settleC | Where-Object { $_.orderId -eq $order.id } | Select-Object -First 1
Check '完成工单生成待支付账单(500元)' ($bill1 -ne $null -and $bill1.status -eq 'PENDING' -and $bill1.amount -eq 500)

# 0 元面议单：无支付环节，创建即已结算
$d0 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='面议零元单'; description='无预算面议'; address='深圳市南山区'; lat=22.547; lng=114.085 } $customer.accessToken
$o0 = PostJson "/orders/$($d0.id)/accept" @{} $electrician.accessToken
PostJson "/orders/$($o0.id)/status" @{ status='ON_SITE' } $electrician.accessToken | Out-Null
PostJson "/orders/$($o0.id)/status" @{ status='REPAIRING' } $electrician.accessToken | Out-Null
PostJson "/orders/$($o0.id)/status" @{ status='AWAITING_ACCEPTANCE' } $electrician.accessToken | Out-Null
PostJson "/orders/$($o0.id)/status" @{ status='COMPLETED' } $customer.accessToken | Out-Null
$settleC0 = GetJson '/settlements/mine' $customer.accessToken
$bill0 = $settleC0 | Where-Object { $_.orderId -eq $o0.id } | Select-Object -First 1
Check '0元面议单创建即已结算(PAID/无支付方式)' ($bill0 -ne $null -and $bill0.status -eq 'PAID' -and $bill0.paymentMethod -eq $null)

$paid = PostJson "/settlements/$($bill1.id)/pay" @{} $customer.accessToken
Check '模拟支付成功(PAID/MOCK)' ($paid.status -eq 'PAID' -and $paid.paymentMethod -eq 'MOCK')
Check '支付记录含支付时间' ($paid.paidAt -ne $null)

ExpectHttp '重复支付被拒绝 400' 400 { PostJson "/settlements/$($bill1.id)/pay" @{} $customer.accessToken }
ExpectHttp '非账单方(电工)支付被拒绝 403' 403 { PostJson "/settlements/$($bill1.id)/pay" @{} $electrician.accessToken }

$settleE = GetJson '/settlements/mine' $electrician.accessToken
$billE = $settleE | Where-Object { $_.orderId -eq $order.id } | Select-Object -First 1
Check '电工账单看到已支付所得(450元)' ($billE -ne $null -and $billE.status -eq 'PAID' -and $billE.electricianAmount -eq 450)

Write-Output '=== 12. 提现 ==='
$wallet = GetJson '/withdrawals/mine' $electrician.accessToken
Check '电工可提现余额 450 元' ($wallet.balance -eq 450)

ExpectHttp '超额提现被拒绝 400' 400 { PostJson '/withdrawals/mine' @{ amount=451 } $electrician.accessToken }

$w1 = PostJson '/withdrawals/mine' @{} $electrician.accessToken
Check '全额提现申请成功(450/REQUESTED)' ($w1.amount -eq 450 -and $w1.status -eq 'REQUESTED')

$wallet2 = GetJson '/withdrawals/mine' $electrician.accessToken
Check '提现受理后余额归零' ($wallet2.balance -eq 0)

ExpectHttp '余额为零再提现被拒绝 400' 400 { PostJson '/withdrawals/mine' @{ amount=1 } $electrician.accessToken }

$adminWd = (GetJson '/admin/withdrawals?status=REQUESTED' $admin.accessToken).list
Check '管理端待审核提现列表含新单' (($adminWd | Where-Object { $_.id -eq $w1.id }) -ne $null)

$wApproved = PostJson "/admin/withdrawals/$($w1.id)/approve" @{} $admin.accessToken
Check '管理员审批通过(PAID)' ($wApproved.status -eq 'PAID')

# 再造一单走驳回流程：验证余额回滚恢复
$d4 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='提现驳回测试单'; description='驳回流程验证'; address='深圳市南山区'; lat=22.547; lng=114.085; budget=500 } $customer.accessToken
$o4 = PostJson "/orders/$($d4.id)/accept" @{} $electrician.accessToken
PostJson "/orders/$($o4.id)/status" @{ status='ON_SITE' } $electrician.accessToken | Out-Null
PostJson "/orders/$($o4.id)/status" @{ status='REPAIRING' } $electrician.accessToken | Out-Null
PostJson "/orders/$($o4.id)/status" @{ status='AWAITING_ACCEPTANCE' } $electrician.accessToken | Out-Null
PostJson "/orders/$($o4.id)/status" @{ status='COMPLETED' } $customer.accessToken | Out-Null
$settleC4 = GetJson '/settlements/mine' $customer.accessToken
$bill4 = $settleC4 | Where-Object { $_.orderId -eq $o4.id } | Select-Object -First 1
PostJson "/settlements/$($bill4.id)/pay" @{} $customer.accessToken | Out-Null

$wallet3 = GetJson '/withdrawals/mine' $electrician.accessToken
Check '新单支付后余额恢复 450 元' ($wallet3.balance -eq 450)

$w2 = PostJson '/withdrawals/mine' @{ amount=450 } $electrician.accessToken
$wRejected = PostJson "/admin/withdrawals/$($w2.id)/reject" @{ note='收款信息不完整' } $admin.accessToken
Check '管理员驳回(REJECTED+备注)' ($wRejected.status -eq 'REJECTED' -and $wRejected.note -eq '收款信息不完整')

$wallet4 = GetJson '/withdrawals/mine' $electrician.accessToken
Check '驳回后余额回滚恢复 450 元' ($wallet4.balance -eq 450)

Write-Output '=== 13. 评价与信用分 ==='
$d5 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='信用分验证需求'; description='仅用于匹配验证'; address='深圳市南山区'; lat=22.547; lng=114.085 } $customer.accessToken
$match5 = GetJson "/demands/$($d5.id)/match" $customer.accessToken
$cand5 = $match5.candidates | Where-Object { $_.electricianId -eq $electrician.user.id } | Select-Object -First 1
Check '初始信用分为 100' ($cand5 -ne $null -and $cand5.creditScore -eq 100)

$r1 = PostJson "/orders/$($order.id)/reviews" @{ score=4; comment='技术过硬，响应快' } $customer.accessToken
Check '顾客评价电工成功(4星)' ($r1.score -eq 4)

ExpectHttp '重复评价被拒绝 400' 400 { PostJson "/orders/$($order.id)/reviews" @{ score=5 } $customer.accessToken }

$match5b = GetJson "/demands/$($d5.id)/match" $customer.accessToken
$cand5b = $match5b.candidates | Where-Object { $_.electricianId -eq $electrician.user.id } | Select-Object -First 1
Check '信用分重算为 80(4星×20)' ($cand5b -ne $null -and $cand5b.creditScore -eq 80)

$r2 = PostJson "/orders/$($order.id)/reviews" @{ score=5 } $electrician.accessToken
Check '电工反向评价需求方成功' ($r2.score -eq 5)

$reviews1 = GetJson "/orders/$($order.id)/reviews" $customer.accessToken
Check '工单评价列表共 2 条' ($reviews1.Count -eq 2)

ExpectHttp '未完成工单评价被拒绝 400' 400 { PostJson "/orders/$($o2.id)/reviews" @{ score=5 } $customer.accessToken }

$phoneO = '136' + (Get-Random -Minimum 10000000 -Maximum 99999999)
$other = PostJson '/auth/register' @{ phone=$phoneO; password='Passw0rd123'; name='测试无关用户'; role='CUSTOMER' } $null
ExpectHttp '工单双方之外用户评价被拒绝 403' 403 { PostJson "/orders/$($order.id)/reviews" @{ score=1 } $other.accessToken }

$adminReviews = (GetJson '/admin/reviews' $admin.accessToken).list
Check '管理端评价列表含新评价' (($adminReviews | Where-Object { $_.id -eq $r1.id }) -ne $null)

# 恶意差评申诉：管理员删除评价后信用分自动重算
DeleteJson "/admin/reviews/$($r1.id)" $admin.accessToken | Out-Null
$match5c = GetJson "/demands/$($d5.id)/match" $customer.accessToken
$cand5c = $match5c.candidates | Where-Object { $_.electricianId -eq $electrician.user.id } | Select-Object -First 1
Check '管理员删除评价后信用分回 100' ($cand5c -ne $null -and $cand5c.creditScore -eq 100)

$reviews2 = GetJson "/orders/$($order.id)/reviews" $customer.accessToken
Check '删除后工单评价剩 1 条' ($reviews2.Count -eq 1)

Write-Output '=== 14. 站内通知 ==='
$notiC = GetJson '/notifications' $customer.accessToken
Check '需求方收到接单/流转/完成/评价通知' ($notiC.unread -ge 4)

$notiE = GetJson '/notifications' $electrician.accessToken
Check '电工收到审核/到账/提现/评价通知' ($notiE.unread -ge 4)

$firstUnread = $notiC.list | Where-Object { $_.readAt -eq $null } | Select-Object -First 1
$readOne = PostJson "/notifications/$($firstUnread.id)/read" @{} $customer.accessToken
Check '单条通知标记已读' ($readOne.readAt -ne $null)

PostJson '/notifications/read-all' @{} $customer.accessToken | Out-Null
$notiC2 = GetJson '/notifications' $customer.accessToken
Check '全部已读后未读数为 0' ($notiC2.unread -eq 0)

$stats2 = GetJson '/admin/stats' $admin.accessToken
Check '看板含提现统计(已打款≥450)' ($stats2.withdrawals.paidTotal -ge 450)

Write-Output '=== 15. 派单+抢单混合（阶段三）==='
# 第二个电工（位置在远处）：Top-1 派单必不命中，用于验证「非派单者不可接」
$phoneE2 = '137' + (Get-Random -Minimum 10000000 -Maximum 99999999)
$electrician2 = PostJson '/auth/register' @{ phone=$phoneE2; password='Passw0rd123'; name='测试电工王师傅'; role='ELECTRICIAN' } $null
Check '第二电工注册成功' ($electrician2.accessToken -ne $null)
$profile2 = PutJson '/users/me/electrician-profile' @{ certNo='EP-2026-0002'; certType='CHARGING_PILE'; skills='充电桩维修'; lat=23.5; lng=113.5 } $electrician2.accessToken
Check '第二电工提交资质(PENDING)' ($profile2.status -eq 'PENDING')
$approved2 = PostJson "/admin/electricians/$($profile2.id)/approve" @{} $admin.accessToken
Check '第二电工审核通过(APPROVED)' ($approved2.status -eq 'APPROVED')

# 发布需求 → 派单 Top-1（本轮电工最近且综合分最高，必被派中）
$d15 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='派单测试需求'; description='优先派单验证'; address='深圳市南山区科技园'; lat=22.547; lng=114.085; budget=300 } $customer.accessToken
Check '发布需求进入派单中(DISPATCHING)' ($d15.poolStatus -eq 'DISPATCHING')

$mineE1 = GetJson '/dispatches/mine' $electrician.accessToken
$disp15 = $mineE1 | Where-Object { $_.demandId -eq $d15.id } | Select-Object -First 1
Check '电工收到派单(PENDING)' ($disp15 -ne $null -and $disp15.status -eq 'PENDING')
Check '派单含需求摘要(标题/地址)' ($disp15 -ne $null -and $disp15.demand.title -eq '派单测试需求' -and $disp15.demand.address -like '*科技园*')

ExpectHttp '非派单电工接派单中需求被拒 400' 400 { PostJson "/orders/$($d15.id)/accept" @{} $electrician2.accessToken }

$o15 = PostJson "/orders/$($d15.id)/accept" @{} $electrician.accessToken
Check '被派单电工接单成功(ACCEPTED)' ($o15.status -eq 'ACCEPTED')

$mineE1b = GetJson '/dispatches/mine' $electrician.accessToken
Check '接单后待响应派单消失(已受理)' (($mineE1b | Where-Object { $_.demandId -eq $d15.id }) -eq $null)

$match15 = GetJson "/demands/$($d15.id)/match" $customer.accessToken
$cand15 = $match15.candidates | Where-Object { $_.electricianId -eq $electrician.user.id } | Select-Object -First 1
Check '匹配v2返回综合分/响应/接单量字段' ($cand15 -ne $null -and $cand15.score -gt 0 -and $cand15.responseMinutes -ne $null -and $cand15.recentOrders -ge 0)
$sorted15 = $true
for ($i = 1; $i -lt $match15.candidates.Count; $i++) {
    if ($match15.candidates[$i].score -gt $match15.candidates[$i-1].score) { $sorted15 = $false; break }
}
Check '候选按综合评分降序' ($match15.candidateCount -ge 2 -and $sorted15)
Check '综合分领先者=距离近的本轮电工' ($match15.candidates[0].electricianId -eq $electrician.user.id)

# 拒绝派单 → 管理员催单转池 → 其他电工可抢
$d16 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='抢单池测试需求'; description='拒绝后转池验证'; address='深圳市南山区科技园'; lat=22.547; lng=114.085 } $customer.accessToken
Check '发布需求进入派单中(DISPATCHING)' ($d16.poolStatus -eq 'DISPATCHING')
$mineE1c = GetJson '/dispatches/mine' $electrician.accessToken
$disp16 = $mineE1c | Where-Object { $_.demandId -eq $d16.id } | Select-Object -First 1
$rej = PostJson "/dispatches/$($disp16.id)/reject" @{} $electrician.accessToken
Check '电工拒绝派单(REJECTED)' ($rej.status -eq 'REJECTED')
ExpectHttp '重复拒绝已处理派单 400' 400 { PostJson "/dispatches/$($disp16.id)/reject" @{} $electrician.accessToken }

$fp = PostJson "/admin/demands/$($d16.id)/force-pool" @{} $admin.accessToken
Check '管理员催单转池(IN_POOL+openPoolAt)' ($fp.poolStatus -eq 'IN_POOL' -and $fp.openPoolAt -ne $null)

$o16 = PostJson "/orders/$($d16.id)/accept" @{} $electrician2.accessToken
Check '转池后第二电工抢单成功(ACCEPTED)' ($o16.status -eq 'ACCEPTED')

ExpectHttp '催单非派单中需求被拒 400' 400 { PostJson "/admin/demands/$($d16.id)/force-pool" @{} $admin.accessToken }

Write-Output '=== 16. 超时自动转池与三方看板（阶段三）==='
$d17 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='超时转池需求'; description='1分钟后自动进抢单池'; address='深圳市南山区科技园'; lat=22.547; lng=114.085 } $customer.accessToken
Check '发布需求进入派单中(DISPATCHING)' ($d17.poolStatus -eq 'DISPATCHING')

# 超时 1 分钟 + 扫描 15 秒：轮询最长 90 秒等待自动转池（懒过期或 cron 清扫触发）
$pooled = $false
$d17x = $null
for ($i = 0; $i -lt 18; $i++) {
    $d17x = GetJson "/demands/$($d17.id)" $customer.accessToken
    if ($d17x.poolStatus -eq 'IN_POOL') { $pooled = $true; break }
    Start-Sleep -Seconds 5
}
Check '超时后自动进入抢单池(≤90s)' ($pooled -and $d17x.openPoolAt -ne $null)
$mineE1d = GetJson '/dispatches/mine' $electrician.accessToken
Check '超时派单已失效(不再待响应)' (($mineE1d | Where-Object { $_.demandId -eq $d17.id }) -eq $null)

# 需求方看板：工单 6 单（完成 3：段5/11/12；段8 与派单段只接单未流转）、累计支付 1000（两笔 500）
$sC = GetJson '/stats/mine' $customer.accessToken
Check '需求方看板: 工单数与累计支付' ($sC.role -eq 'CUSTOMER' -and $sC.orders.total -eq 6 -and $sC.orders.completed -eq 3 -and $sC.paidAmount -eq 1000)

# 电工看板：所得 900（两笔 450）、余额 450（一单已打款、一单驳回回滚）、信用分 100
$sE = GetJson '/stats/mine' $electrician.accessToken
Check '电工看板: 所得/余额/信用分' ($sE.role -eq 'ELECTRICIAN' -and $sE.income.earned -eq 900 -and $sE.income.balance -eq 450 -and $sE.credit.creditScore -eq 100)
Check '电工看板: 接单数与完成率' ($sE.orders.total -eq 5 -and $sE.orders.completed -eq 3 -and $sE.orders.completionRate -eq 60)

# 平台看板：里程碑核心指标（GMV / 匹配率 / 30 分钟响应达成率）
$stats3 = GetJson '/admin/stats' $admin.accessToken
Check '平台看板: GMV=1000/佣金=100' ($stats3.platform.gmv -eq 1000 -and $stats3.platform.commission -eq 100)
Check '平台看板: 30分钟响应达成率100%' ($stats3.platform.responseWithin30Rate -eq 100)
Check '平台看板: 匹配率与耗时指标存在' ($stats3.platform.matchRate -gt 0 -and $stats3.platform.avgAcceptMinutes -ne $null -and $stats3.platform.avgDispatchResponseMinutes -ne $null)
Check '平台看板: 旧字段兼容' ($stats3.users -ge 5 -and $stats3.orders.total -ge 6)

Write-Output '=== 17. 阶段四：健康检查/限流/脱敏/审计/分页/恢复上架/孤儿清理 ==='
# A. 健康检查：无 token 可访问
$health = GetJson '/health' $null
Check '健康检查: 无 token 可访问且 status=ok' ($health.status -eq 'ok')
Check '健康检查: 返回版本号与运行时长' ($health.version -ne $null -and $health.uptime -ge 0)

# B. 登录/注册限流：throttler v6 按「控制器方法」分桶（login 与 register 各自计数），配额 10/1h
#    login 桶已有 1 次（段1 管理员登录）：第 2~10 次错误密码仍 401，第 11 次触发 429
#    register 桶已有 4 次（段1×2/段13/段15）：再注册 4 次不触发
ExpectHttp '限流: 错误密码第1次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 错误密码第2次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 错误密码第3次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 错误密码第4次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 错误密码第5次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 错误密码第6次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 错误密码第7次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 错误密码第8次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 错误密码第9次 401' 401 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
ExpectHttp '限流: 第10次(login桶第11个请求)触发 429' 429 { PostJson '/auth/login' @{ phone='13800000000'; password='WrongPass1' } $null }
$rB1 = PostJson '/auth/register' @{ phone=('130' + (Get-Random -Minimum 10000000 -Maximum 99999999)); password='Passw0rd123'; name='限流测试用户'; role='CUSTOMER' } $null
$rB2 = PostJson '/auth/register' @{ phone=('131' + (Get-Random -Minimum 10000000 -Maximum 99999999)); password='Passw0rd123'; name='限流测试用户'; role='CUSTOMER' } $null
$rB3 = PostJson '/auth/register' @{ phone=('132' + (Get-Random -Minimum 10000000 -Maximum 99999999)); password='Passw0rd123'; name='限流测试用户'; role='CUSTOMER' } $null
$rB4 = PostJson '/auth/register' @{ phone=('134' + (Get-Random -Minimum 10000000 -Maximum 99999999)); password='Passw0rd123'; name='限流测试用户'; role='CUSTOMER' } $null
Check '限流: register 桶 4 次新注册不触发' ($rB1.accessToken -ne $null -and $rB2.accessToken -ne $null -and $rB3.accessToken -ne $null -and $rB4.accessToken -ne $null)

# C. 手机号隐私脱敏：大厅/匹配候选脱敏，详情对业务相关方放行，工单双方完整
$hall17 = GetJson '/demands?deviceType=CHARGING_PILE' $customer.accessToken
Check '脱敏: 大厅发布人手机号掩码' ($hall17.Count -ge 1 -and $hall17[0].customer.phone -match '^1\d{2}\*{4}\d{4}$')
$match17 = GetJson "/demands/$($d17.id)/match" $customer.accessToken
Check '脱敏: 匹配候选手机号全部掩码' ($match17.candidates.Count -ge 1 -and @($match17.candidates | Where-Object { $_.phone -notmatch '^1\d{2}\*{4}\d{4}$' }).Count -eq 0)
$d16Detail = GetJson "/demands/$($d16.id)" $customer.accessToken
Check '脱敏: 发布者看详情双方完整号' ($d16Detail.customer.phone -eq $phoneC -and @($d16Detail.orders)[0].electrician.phone -eq $phoneE2)
$d16E1View = GetJson "/demands/$($d16.id)" $electrician.accessToken
Check '脱敏: 无关电工看详情双方掩码' ($d16E1View.customer.phone -match '^1\d{2}\*{4}\d{4}$' -and @($d16E1View.orders)[0].electrician.phone -match '^1\d{2}\*{4}\d{4}$')
$mineE2 = GetJson '/orders/mine' $electrician2.accessToken
$o16E2 = $mineE2 | Where-Object { $_.demandId -eq $d16.id } | Select-Object -First 1
Check '脱敏: 电工侧工单含需求方完整号(阶段四修复)' ($o16E2 -ne $null -and $o16E2.demand.customer.phone -eq $phoneC)
$mineC17 = GetJson '/orders/mine' $customer.accessToken
$o16C = $mineC17 | Where-Object { $_.demandId -eq $d16.id } | Select-Object -First 1
Check '脱敏: 需求方侧工单含电工完整号' ($o16C -ne $null -and $o16C.electrician.phone -eq $phoneE2)

# D. 管理操作审计日志（段 2 approve×1、段 9 offline×1、段 12 提现批/驳×2、段 13 删评×1、段 15 approve+催单×2 = 7）
function ActCount($action) {
    return @($auditLogs.list | Where-Object { $_.action -eq $action }).Count
}
$auditLogs = GetJson '/admin/audit-logs' $admin.accessToken
Check '审计: 精确总数 7 条' ($auditLogs.total -eq 7 -and @($auditLogs.list).Count -eq 7)
Check '审计: 含管理员姓名' (@($auditLogs.list)[0].admin.name -eq '平台管理员')
Check '审计: action 分布精确' (
    (ActCount 'PROFILE_APPROVE') -eq 2 -and (ActCount 'DEMAND_OFFLINE') -eq 1 -and
    (ActCount 'WITHDRAWAL_APPROVE') -eq 1 -and (ActCount 'WITHDRAWAL_REJECT') -eq 1 -and
    (ActCount 'REVIEW_DELETE') -eq 1 -and (ActCount 'DEMAND_FORCE_POOL') -eq 1)
$auditP1 = GetJson '/admin/audit-logs?pageSize=3' $admin.accessToken
Check '审计: 分页 pageSize=3 (list=3/total=7)' (@($auditP1.list).Count -eq 3 -and $auditP1.total -eq 7 -and $auditP1.page -eq 1 -and $auditP1.pageSize -eq 3)
$auditP2 = GetJson '/admin/audit-logs?page=3&pageSize=3' $admin.accessToken
Check '审计: 第3页仅剩 1 条' (@($auditP2.list).Count -eq 1 -and $auditP2.total -eq 7)
$auditF1 = GetJson '/admin/audit-logs?action=PROFILE_APPROVE' $admin.accessToken
Check '审计: 按 action 过滤' ($auditF1.total -eq 2 -and @($auditF1.list | Where-Object { $_.action -ne 'PROFILE_APPROVE' }).Count -eq 0)
$auditF2 = GetJson "/admin/audit-logs?adminId=$($admin.user.id)" $admin.accessToken
Check '审计: 按 adminId 过滤' ($auditF2.total -eq 7)
ExpectHttp '审计: pageSize 超上限 400' 400 { GetJson '/admin/audit-logs?pageSize=999' $admin.accessToken }
ExpectHttp '审计: page 非法 400' 400 { GetJson '/admin/audit-logs?page=0' $admin.accessToken }

# E. 管理端分页（9 个需求 / 6 个工单 / 2 个提现 / 1 条评价 / 0 待审核）
$pgDemands = GetJson '/admin/demands?pageSize=3' $admin.accessToken
Check '分页: 需求 total=9/list=3' ($pgDemands.total -eq 9 -and @($pgDemands.list).Count -eq 3)
$pgOrders = GetJson '/admin/orders' $admin.accessToken
Check '分页: 工单 total=6' ($pgOrders.total -eq 6 -and @($pgOrders.list).Count -eq 6)
$pgWd = GetJson '/admin/withdrawals' $admin.accessToken
Check '分页: 提现 total=2' ($pgWd.total -eq 2)
$pgReviews = GetJson '/admin/reviews' $admin.accessToken
Check '分页: 评价 total=1' ($pgReviews.total -eq 1)
$pgPending = GetJson '/admin/electricians/pending' $admin.accessToken
Check '分页: 待审核 total=0' ($pgPending.total -eq 0)
ExpectHttp '分页: pageSize=0 被拒 400' 400 { GetJson '/admin/demands?pageSize=0' $admin.accessToken }

# F. 需求恢复上架：OFFLINE → OPEN + 直接进抢单池（不重复派单）
$d18 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='恢复上架测试需求'; description='下架后恢复验证'; address='深圳市南山区科技园'; lat=22.547; lng=114.085 } $customer.accessToken
Check '恢复: 新需求发布(OPEN)' ($d18.status -eq 'OPEN')
$off18 = PostJson "/admin/demands/$($d18.id)/offline" @{} $admin.accessToken
Check '恢复: 下架成功(OFFLINE)' ($off18.status -eq 'OFFLINE')
$hallF = GetJson '/demands?deviceType=CHARGING_PILE' $customer.accessToken
Check '恢复: 下架后大厅不可见' (($hallF | Where-Object { $_.id -eq $d18.id }) -eq $null)
$restored = PostJson "/admin/demands/$($d18.id)/restore" @{} $admin.accessToken
Check '恢复: 重新上架 OPEN+IN_POOL+openPoolAt' ($restored.status -eq 'OPEN' -and $restored.poolStatus -eq 'IN_POOL' -and $restored.openPoolAt -ne $null)
$hallF2 = GetJson '/demands?deviceType=CHARGING_PILE' $customer.accessToken
Check '恢复: 上架后大厅可见' (($hallF2 | Where-Object { $_.id -eq $d18.id }) -ne $null)
ExpectHttp '恢复: 重复恢复非 OFFLINE 需求 400' 400 { PostJson "/admin/demands/$($d18.id)/restore" @{} $admin.accessToken }
$o18 = PostJson "/orders/$($d18.id)/accept" @{} $electrician2.accessToken
Check '恢复: 转池后电工可抢单(ACCEPTED)' ($o18.status -eq 'ACCEPTED')

# G. 孤儿文件清理：清空 uploads 后重传被新需求引用的文件 + 两个孤儿（老/新各一，24h 宽限只删老的）
$uploadsDir = Join-Path $backendDir 'uploads'
Remove-Item (Join-Path $uploadsDir '*') -Force -ErrorAction SilentlyContinue
$upload2 = UploadFile $customer.accessToken
$d19 = PostJson '/demands' @{ deviceType='CHARGING_PILE'; title='文件引用测试需求'; description='清理引用验证'; photos=$upload2.url; address='深圳市南山区'; lat=22.547; lng=114.085 } $customer.accessToken
Check '清理: 新需求引用上传文件' ($d19.photos -eq $upload2.url)
$orphanOld = Join-Path $uploadsDir 'orphan-old.png'
[System.IO.File]::WriteAllText($orphanOld, 'old')
(Get-Item $orphanOld).LastWriteTime = (Get-Date).AddDays(-2)
$orphanFresh = Join-Path $uploadsDir 'orphan-fresh.png'
[System.IO.File]::WriteAllText($orphanFresh, 'fresh')
$clean = PostJson '/admin/uploads/cleanup' @{} $admin.accessToken
Check '清理: scanned=3/orphans=2' ($clean.scanned -eq 3 -and $clean.orphans -eq 2)
Check '清理: deleted=1/freedBytes>0/skippedFresh=1' ($clean.deleted -eq 1 -and $clean.freedBytes -gt 0 -and $clean.skippedFresh -eq 1)
Check '清理: 被引用文件保留' (Test-Path (Join-Path $uploadsDir ($upload2.url -replace '^/uploads/', '')))
Check '清理: 24h 前孤儿已删除' (-not (Test-Path $orphanOld))
Check '清理: 新鲜孤儿保留(宽限)' (Test-Path $orphanFresh)

# H. 审计尾账：+下架(d18)/+恢复(d18)/+清理 = 10 条
$auditTail = GetJson '/admin/audit-logs' $admin.accessToken
Check '审计尾账: 总数 10 (7+下架+恢复+清理)' ($auditTail.total -eq 10)
$auditRestore = GetJson '/admin/audit-logs?action=DEMAND_RESTORE' $admin.accessToken
Check '审计尾账: DEMAND_RESTORE 1 条且指向 d18' ($auditRestore.total -eq 1 -and @($auditRestore.list)[0].targetId -eq $d18.id)
$auditCleanup = GetJson '/admin/audit-logs?action=UPLOADS_CLEANUP' $admin.accessToken
Check '审计尾账: UPLOADS_CLEANUP 1 条' ($auditCleanup.total -eq 1)
$auditOffline = GetJson '/admin/audit-logs?action=DEMAND_OFFLINE' $admin.accessToken
Check '审计尾账: DEMAND_OFFLINE 2 条(段9+段17F)' ($auditOffline.total -eq 2)

Write-Output ''
Write-Output "===== 结果: PASS=$pass FAIL=$fail ====="
if ($fail -gt 0) { exit 1 }
