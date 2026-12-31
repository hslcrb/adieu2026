import { notFound } from 'next/navigation'
import { sharedRolling } from '../../../lib/shared-rolling'
import Guide from '../../../components/Guide'
import PublicSchema from '../../../components/PublicSchema'
import { questions } from '../../../lib/diary'
import { pages, publicMetadata } from '../../../lib/public-pages'

const guides = {
  review: {
    lead: '한 단어, 장면, 사람, 마음, 용기, 사랑, 내년의 나. 떠오르는 주제부터 한 문장씩 적어 보세요.',
    content: Review,
  },
  'rolling-paper': {
    lead: 'Google 계정으로 친구끼리 쓰는 새해 종이와 링크만 있으면 쓸 수 있는 아듀 종이 중에서 골라 보세요.',
    content: RollingPaper,
  },
  letters: {
    lead: '편지함에서 ‘미래의 나에게’를 고르고 한국 시간으로 날짜와 시각을 정하세요. 그 시각이 지나면 같은 계정의 편지함에서 읽을 수 있어요.',
    content: Letters,
  },
} as const

type Props = { params: Promise<{ topic: string }> }
export const dynamicParams = false
const topics = Object.keys(guides) as (keyof typeof guides)[]
export const generateStaticParams = () => topics.map(topic => ({ topic }))

function lookup(topic: string) {
  if (!Object.hasOwn(guides, topic)) notFound()
  return topic as keyof typeof guides
}

export async function generateMetadata({ params }: Props) {
  return publicMetadata(`/guides/${lookup((await params).topic)}`)
}

export default async function GuidePage({ params }: Props) {
  const topic = lookup((await params).topic)
  const path = `/guides/${topic}` as const
  const { lead, content: Content } = guides[topic]
  return (
    <Guide title={pages[path][0]} subtitle={lead}>
      <PublicSchema path={path} />
      <Content />
      <h2>함께 읽기</h2>
      <ul>
        {topics.filter(item => item !== topic).map(item => {
          const href = `/guides/${item}` as const
          return <li key={href}><a href={href}>{pages[href][0]}</a></li>
        })}
      </ul>
    </Guide>
  )
}

function Review() {
  const examples = [
    '환승. 두 번이나 직장을 옮겼고, 요즘은 버스를 한 번만 타면 집에 온다.',
    '6월의 첫 토요일. 비가 와서 돗자리를 접고 친구들과 정류장에서 김밥을 먹었다.',
    '면접 끝날 시간에 맞춰 전화해 준 언니, 그날은 결과를 묻지 않아 줘서 고마웠어.',
    '조바심. 답장을 기다리며 우편함을 하루에 몇 번씩 열었다.',
    '수영장에 가기 싫은 날에도 일단 수영복을 가방에 넣었지.',
    '아빠가 보내 주는 서툰 파노라마 사진. 우리 집 강아지가 가끔 두 마리로 찍힌다.',
    '혼자 이사한 첫날, 바닥에 앉아 먹던 짜장면이 얼마나 맛있었는지 잊지 마.',
  ]
  return <>
    <h2 id="questions">한 해를 돌아보는 일곱 가지 질문</h2>
    <p>아듀 2026의 회고 질문에 짧은 답변 예시를 붙였어요. 첫 질문이 막막하다면 올해 찍은 사진 한 장을 골라 보세요. 셔터를 누르기 직전에 무슨 일이 있었나요? 그 이야기로 두 번째 질문부터 시작해도 좋아요.</p>
    {questions.map(({ label, title }, i) => (
      <section key={label} id={`question-${i + 1}`}>
        <h3>{i + 1}. {title.replaceAll('\n', ' ')}</h3>
        <p>“{examples[i]}”</p>
      </section>
    ))}
    <h2 id="sharing">답변을 쓰면 친구에게 바로 보이나요?</h2>
    <p>회고를 저장해도 친구에게 자동으로 공개되지 않아요. 연말결산에서 보여 줄 답과 사진을 고른 뒤 결과 링크를 만들어 보내세요. <a href="/help#sharing">공유되는 항목 확인하기</a></p>
    <p><a href="/review">내 2026년 돌아보기</a></p>
  </>
}

function RollingPaper() {
  return <>
    <h2 id="friends">새해 롤링페이퍼에 친구를 초대하려면?</h2>
    <p><a href={sharedRolling + '#create'}>내 종이 만들기</a>를 열고 Google 계정으로 로그인하세요. 친구에게 16자리 초대 코드나 초대 링크를 보내세요. 초대는 함께 쓸 사람에게만 보내 주세요.</p>
    <p>초대를 받았다면 <a href={sharedRolling + '#join'}>초대 코드로 참여</a>를 열거나 받은 링크를 누르세요. 같은 Google 계정으로 <a href={sharedRolling + '#boards'}>내 종이 목록</a>에서 다시 열 수 있어요. 아듀의 기억의 열쇠는 필요 없어요.</p>
    <h2 id="create">아듀의 초대 링크는 어떻게 만드나요?</h2>
    <ol>
      <li><a href="/rolling">롤링페이퍼</a>를 열고 Google 계정으로 로그인하세요. 처음이라면 <a href="/help#start">보관함 설정</a>을 마치세요.</li>
      <li>아듀 작업실에서 종이 제목과 친구들에게 건넬 질문을 적고 종이 질감을 고르세요.</li>
      <li>‘새 롤링페이퍼 만들기’를 누른 뒤 ‘초대 링크 복사’를 선택하세요. 주소창에는 방을 만든 사람의 작업 주소가 보일 수 있어요.</li>
    </ol>
    <h2 id="examples">어떤 질문을 적으면 좋을까요?</h2>
    <ul>
      <li><strong>졸업하는 반 친구들에게</strong> 우리 반에서 유행했던 말 중에 아직도 쓰는 말이 있어?</li>
      <li><strong>함께 일한 동료에게</strong> 올해 동료 덕분에 한숨 돌렸던 순간이 있나요?</li>
      <li><strong>오랜 친구들에게</strong> 올해 같이 갔던 곳 중 한 군데만 다시 간다면 어디로 갈래?</li>
    </ul>
    <h2 id="join">로그인 없이 쪽지를 쓰려면?</h2>
    <p>아듀 초대 링크를 열고 이름이나 별명을 적으세요. 글꼴을 골라 타이핑하거나 손으로 쓰고 ‘종이에 붙이기’를 누르세요. 링크가 열리지 않으면 보낸 사람에게 # 뒤까지 포함된 주소를 다시 요청하세요.</p>
    <h2 id="close">누가 읽을 수 있나요?</h2>
    <p>아듀 초대 주소를 전달받은 사람은 누구나 쪽지를 읽고 쓸 수 있어요. 초대 링크는 함께 쓸 사람에게만 보내세요. 만든 사람이 휴지통 모양의 ‘롤링페이퍼 닫기’를 누르고 확인하면 모든 쪽지가 영구 삭제됩니다.</p>
  </>
}

function Letters() {
  return <>
    <h2 id="write">미래의 나에게 무슨 말을 쓸까요?</h2>
    <p>나중에는 기억나지 않을 오늘의 풍경 하나와, 편지를 여는 날 궁금할 일 하나를 적어 보세요.</p>
    <p>“오늘은 이사 온 동네에서 처음으로 단골 빵집이 생겼어. 사장님이 내가 고르기도 전에 소금빵을 봉투에 담으시더라. 이 편지를 읽을 때도 일요일마다 그 길을 걷고 있을까?”</p>
    <h2 id="schedule">배달 날짜는 어떻게 정하나요?</h2>
    <ol>
      <li>Google 계정으로 로그인하고 <a href="/letters?view=self">미래의 나에게</a>를 여세요.</li>
      <li>편지를 쓰고 다시 읽고 싶은 날짜와 시각을 한국 시간으로 맞추세요. 해외에 있다면 시차를 확인하세요.</li>
      <li>받는 사람과 내용을 확인한 뒤 예약하세요. 편지함의 ‘도착 예정’에서 일정을 확인할 수 있어요.</li>
    </ol>
    <h2 id="delivery">휴대폰 시간을 바꾸면 미리 열 수 있나요?</h2>
    <p>배달 시각은 서버 시계로 판단해요. 휴대폰 시계를 앞당겨도 먼저 열 수 없어요. <a href="/security">편지가 보관되는 방식 보기</a></p>
    <h2 id="cancel">예약을 바꾸거나 취소할 수 있나요?</h2>
    <p>예약이 끝나면 편지 내용과 배달 시각을 바꾸거나 취소할 수 없어요. 예약 편지는 배달 뒤에도 한 통씩 지울 수 없으니 보내기 전에 한 번 더 읽어 보세요.</p>
    <p>친구에게 쓰고 싶다면 <a href="/help#letters">친구의 미니홈피나 회고에서 편지 보내기</a>를 참고하세요.</p>
  </>
}
