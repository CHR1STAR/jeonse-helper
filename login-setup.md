# 전세계약 도우미 로그인 연결

## 웹앱과 데이터베이스

1. Supabase 프로젝트를 만들고 SQL Editor에서 `jeonse-supabase.sql`을 실행한다. Data API에서 `public` 스키마를 사용할 수 있어야 한다.
   이어서 `001-listings-and-visit-checks.sql`을 실행한다. 이미 운영 중인 프로젝트에는 두 번째 SQL만 적용한다. 새 웹앱을 배포하기 전에 실행하며 기존 기록도 이 단계에서 옮겨진다.
2. `index.html`의 `cloudConfig`에 프로젝트 URL과 **Publishable key**를 넣는다.
3. `index.html`과 `jeonse-example-rooms.png`를 같은 폴더에 두고 정적 웹 호스팅에 올린다. Supabase의 Authentication URL Configuration에서 배포한 웹 주소를 Site URL과 Redirect URLs에 등록한다.

## 아이디 회원가입과 로그인

- Render 배포 전에 같은 Supabase 프로젝트에 `supabase/functions/jeonse-signup/index.ts`를 `jeonse-signup` Edge Function으로 배포한다. 가입 전에는 세션이 없으므로 이 함수에서만 JWT 확인을 끈다. 다른 인증 설정은 그대로 사용한다.
- 이메일 제공자를 사용하는 기존 프로젝트에서 함수가 서비스 역할로 아이디 계정을 만든다. 아이디는 영문·숫자·밑줄 3~24자이며 대소문자를 구분하지 않는다. 가입자는 이름과 8자 이상의 비밀번호를 입력한다. 함수는 예약된 내부 주소만 생성하므로 가입 메일을 발송하지 않는다. 서비스 역할 키는 함수 환경의 기본 제공 값으로만 사용한다. [Supabase 관리자 계정 생성](https://supabase.com/docs/reference/javascript/auth-admin-createuser)
- 기존 이메일·비밀번호 계정은 아이디란에 이메일을 입력해 같은 기록을 이어서 볼 수 있다. Google로만 로그인했던 계정은 배포 전에 기존 버전에서 **내 계정 → 이메일 로그인용 비밀번호 설정**을 완료한다.

활성화한 방식으로 로그인해 매물을 저장한다. 다른 브라우저에서 같은 계정으로 로그인해 매물과 멈춘 계약 질문을 확인한다. 별도의 계정에서는 이 기록을 읽거나 바꿀 수 없는지 확인한다.

비회원으로 만든 기록이 있으면 로그인 후 내 계정에서 기록을 옮길 수 있다. 기존 계정 매물에 추가하며, 서버 저장이 확인되면 이 브라우저의 비회원 기록을 정리한다. 여러 기기가 동시에 수정하면 최신 서버 기록을 덮어쓰기 전에 동기화를 멈추고 계정 화면에 표시한다.
