import { getAuthenticatedClient, invalidateSession } from "./auth";

// TODO: endpoint chưa xác nhận qua DevTools thật - đoán theo pattern của danhmuchocphan.
const TKB_PATH = "/dangkyhocphan/sinhvien/thoikhoabieu";

export interface ThoiKhoaBieuParams {
  namHoc: string;
  hocKy: number;
}

export async function getThoiKhoaBieu(params: ThoiKhoaBieuParams) {
  const query = {
    dkmh_tu_dien_nien_khoa_nam_hoc: params.namHoc,
    dkmh_tu_dien_hoc_ky_ma: params.hocKy,
  };

  let client = await getAuthenticatedClient();
  try {
    const res = await client.get(TKB_PATH, { params: query });
    return res.data;
  } catch (err: any) {
    if (err.response?.status === 401) {
      invalidateSession();
      client = await getAuthenticatedClient();
      const res = await client.get(TKB_PATH, { params: query });
      return res.data;
    }
    throw err;
  }
}