// 화면에 그대로 보여줄 수 있는 에러 (status: HTTP 상태 코드)
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}
