import type {PluginAgentConfiguration,PluginAgentConfigurationContext} from '@get-bb/plugin-sdk';

// Select by stable project ID, never by a mutable name, directory or provider.
export function projectAgentConfiguration(context:PluginAgentConfigurationContext):PluginAgentConfiguration {
  if(context.project.id!=='proj_5x2rusdkjs')return {tools:[],skills:[]};
  return {tools:['spitakimou_mail_read'],skills:['spitakimou-assistant','spitakimou-content']};
}
