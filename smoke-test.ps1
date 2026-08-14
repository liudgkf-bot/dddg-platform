# 全链路 smoke test：注册→审核→发布→匹配→接单→状态流转→结算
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

$pending = GetJson '/admin/electricians/pending' $admin.accessToken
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

$adminDemands = GetJson '/admin/demands?status=OPEN' $admin.accessToken
Check '管理端需求列表含新需求' (($adminDemands | Where-Object { $_.id -eq $d3.id }) -ne $null)

$offlined = PostJson "/admin/demands/$($d3.id)/offline" @{} $admin.accessToken
Check '下架成功(OFFLINE)' ($offlined.status -eq 'OFFLINE')

$listAfter = GetJson '/demands?deviceType=CHARGING_PILE' $customer.accessToken
Check '下架后大厅不再展示' (($listAfter | Where-Object { $_.id -eq $d3.id }) -eq $null)

$adminOrders = GetJson '/admin/orders' $admin.accessToken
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

Write-Output ''
Write-Output "===== 结果: PASS=$pass FAIL=$fail ====="
if ($fail -gt 0) { exit 1 }
