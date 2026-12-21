// Средние модули суточных скоростей по всем записям data/eph.bin.
const mean=[0.9856460026,13.1762555676,1.2174303959,1.0413487732,0.5661128043,
 0.1329905012,0.0694573677,0.0334840484,0.0212048353,0.0164788788,0.052953929,0.0475023818];
mean.push(mean[10],4069.0137287/36525); // Южный узел и средняя Лилит

export function formatSpeed(i,v,unit,direction=false,digits=5){
 const reference=direction?1/365.2425:mean[i];
 if(unit==='percent'&&reference)return (100*v/reference).toFixed(1)+'%';
 return v.toFixed(digits)+'°/сут.';
}
