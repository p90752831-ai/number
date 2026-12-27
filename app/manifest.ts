import type {MetadataRoute} from 'next'
export default function manifest():MetadataRoute.Manifest{
 return {name:'Number — социальная сеть',short_name:'Number',display:'standalone',background_color:'#11131a',theme_color:'#5146b4',start_url:'/',icons:[{src:'/mark.svg',sizes:'any',type:'image/svg+xml'}]}
}
