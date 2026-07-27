import { getAuthenticatedClient, invalidateSession } from "./auth";

const DANH_MUC_PATH = "/dangkyhocphan/sinhvien/danhmuchocphan";

export interface DanhMucHocPhanParams {
  namHoc: string;
  hocKy: number;
  maHocPhan: string;
}

export async function getDanhMucHocPhan(params: DanhMucHocPhanParams) {
  const query = {
    dkmh_tu_dien_nien_khoa_nam_hoc: params.namHoc,
    dkmh_tu_dien_hoc_ky_ma: params.hocKy,
    dkmh_tu_dien_hoc_phan_ma: params.maHocPhan,
  };

  let client = await getAuthenticatedClient();
  try {
    const res = await client.get(DANH_MUC_PATH, { params: query });
    return res.data;
  } catch (err: any) {
    if (err.response?.status === 401) {
      invalidateSession();
      client = await getAuthenticatedClient();
      const res = await client.get(DANH_MUC_PATH, { params: query });
      return res.data;
    }
    throw err;
  }
}