package com.obdai.diagnostic.service;
import com.obdai.diagnostic.api.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import java.nio.charset.StandardCharsets;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class DtcParser {
    private static final Pattern CODE=Pattern.compile("(?i)(?<![A-Z0-9])[PCBU]\\s*[0-3]\\s*[A-F0-9]\\s*[A-F0-9]\\s*[A-F0-9](?![A-Z0-9])");
    private static final Pattern STATUS=Pattern.compile("(?i)\\b((?:NO|NOT)\\s+)?(CURRENT|PRESENT|ACTIVE|HISTORY|HISTORICAL|PAST|PREVIOUS|CLEARED|INACTIVE|PERMANENT|PENDING|STORED)\\b");
    private static final Pattern VIN=Pattern.compile("(?i)(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])");
    private static final Pattern MILEAGE=Pattern.compile("(?i)(?:mileage|odometer|distance)\\s*[:=,]?\\s*(\\d{1,9})\\s*(mi|miles|km|kilometers)?");
    public record ParsedScan(List<String> codes,int omittedCodeCount,int foundCodeCount,String vin,Long mileage,String format,String text) {}
    private enum CodeStatus { CURRENT, NON_CURRENT, UNKNOWN }
    private record StatusMarker(int index,CodeStatus status) {}
    public ParsedScan parse(MultipartFile file){
        String name=Optional.ofNullable(file.getOriginalFilename()).orElse("scan.txt");
        String extension=name.lastIndexOf('.')<0?"":name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
        if(file.isEmpty())throw ApiException.badRequest("The uploaded file is empty.");
        if(file.getSize()>20L*1024*1024)throw ApiException.badRequest("Upload exceeds the 20 MB limit.");
        try{
            String text=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(file.getBytes())).toString();
            if(text.indexOf('\0')>=0)throw ApiException.badRequest("This file is binary and cannot be parsed as a scanner export.");
            long controls=text.chars().filter(c->Character.isISOControl(c)&&c!='\n'&&c!='\r'&&c!='\t'&&c!='\f').count();
            if(!text.isBlank()&&controls/(double)text.length()>0.01)throw ApiException.badRequest("This file does not look like a text-based scanner export.");
            Map<String,CodeStatus> codeStatuses=extractStatuses(text);
            List<String> currentCodes=codeStatuses.entrySet().stream().filter(e->e.getValue()==CodeStatus.CURRENT).map(Map.Entry::getKey).toList();
            int omittedCodes=(int)codeStatuses.values().stream().filter(s->s!=CodeStatus.CURRENT).count();
            Matcher vinMatcher=VIN.matcher(text);String vin=vinMatcher.find()?vinMatcher.group().toUpperCase(Locale.ROOT):null;
            Matcher miles=MILEAGE.matcher(text);Long mileage=miles.find()?toMiles(safeLong(miles.group(1)),miles.group(2)):null;
            String format=Set.of("txt","csv","json","xml","log").contains(extension)?extension:"unknown";
            return new ParsedScan(currentCodes,omittedCodes,codeStatuses.size(),vin,mileage,format,text);
        }catch(ApiException e){throw e;}catch(Exception e){throw ApiException.badRequest("The uploaded file could not be read as UTF-8 text.");}
    }
    private Map<String,CodeStatus> extractStatuses(String text){
        LinkedHashMap<String,CodeStatus> result=new LinkedHashMap<>();
        CodeStatus sectionStatus=CodeStatus.UNKNOWN;
        for(String originalLine:text.split("\\R")){
            for(String rawSegment:originalLine.split("[;|]")){
                String line=rawSegment.replaceAll("([a-z])([A-Z])","$1 $2").replace('_',' ').replace('-',' ');
                Matcher codeMatcher=CODE.matcher(line);
                List<StatusMarker> markers=new ArrayList<>();Matcher statusMatcher=STATUS.matcher(line);
                while(statusMatcher.find()){
                    String qualifier=statusMatcher.group(1),word=statusMatcher.group(2).toUpperCase(Locale.ROOT);
                    String valueAfter=line.substring(statusMatcher.end(),Math.min(line.length(),statusMatcher.end()+24));
                    boolean falseValue=valueAfter.matches("(?i)^\\s*[\"']?\\s*[:=]\\s*[\"']?(?:false|no|0|inactive|off)\\b.*");
                    CodeStatus status=qualifier!=null||falseValue||!List.of("CURRENT","PRESENT","ACTIVE").contains(word)?CodeStatus.NON_CURRENT:CodeStatus.CURRENT;
                    markers.add(new StatusMarker(statusMatcher.start(),status));
                }
                List<Map.Entry<String,CodeStatus>> codes=new ArrayList<>();
                while(codeMatcher.find()){
                    String code=codeMatcher.group().replaceAll("\\s+","").toUpperCase(Locale.ROOT);
                    CodeStatus status=markers.isEmpty()?sectionStatus:nearestStatus(markers,codeMatcher.start());
                    codes.add(Map.entry(code,status));
                }
                if(!codes.isEmpty()){
                    for(var codeEntry:codes){
                        String code=codeEntry.getKey();CodeStatus status=codeEntry.getValue();
                        if(!result.containsKey(code)||status==CodeStatus.CURRENT)result.put(code,status);
                    }
                }else if(!markers.isEmpty())sectionStatus=markers.get(markers.size()-1).status();
            }
        }
        return result;
    }
    private CodeStatus nearestStatus(List<StatusMarker> markers,int codeIndex){
        return markers.stream().min(Comparator.comparingInt(m->Math.abs(m.index()-codeIndex))).map(StatusMarker::status).orElse(CodeStatus.UNKNOWN);
    }
    private Long safeLong(String v){try{return Long.parseLong(v);}catch(NumberFormatException e){return null;}}
    private Long toMiles(Long value,String unit){return value==null?null:unit!=null&&unit.toLowerCase(Locale.ROOT).startsWith("k")?Math.round(value*0.621371):value;}
}
